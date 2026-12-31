package dev.lisek.hud.test;

import com.mojang.blaze3d.platform.InputConstants;
import dev.lisek.hud.Hits;
import dev.lisek.hud.HudScreen;
import dev.lisek.hud.LisekHud;
import dev.lisek.hud.Social;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.security.MessageDigest;
import java.util.HexFormat;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.minecraft.client.CameraType;
import net.minecraft.client.gui.components.debug.DebugScreenEntries;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

/** Przechodzi przez HUD, panel, zoom i (gdy ustawiono serwer testowy) funkcje społeczności. Zapisuje zrzuty ekranu. */
public final class HudTest implements FabricClientGameTest {
	private static final java.util.Set<String> NEW = java.util.Set.of("keys", "effects", "armor", "combo", "reach");

	private static void check(boolean ok, String what) {
		if (!ok) throw new AssertionError(what);
	}

	@Override
	public void runTest(ClientGameTestContext ctx) {
		try (var world = ctx.worldBuilder().create()) {
			ctx.waitTicks(40);
			ctx.runOnClient(mc -> {
				LisekHud.crosshair.cfg.on = true;
				mc.player.getInventory().setItem(0, new ItemStack(Items.ENDER_PEARL, 4));
				mc.player.getCooldowns().addCooldown(new ItemStack(Items.ENDER_PEARL), 400);
			});
			ctx.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
			ctx.waitTicks(2);
			ctx.takeScreenshot("hud");

			float before = ctx.computeOnClient(mc -> mc.gameRenderer.mainCamera().getFov());
			ctx.getInput().holdKey(InputConstants.KEY_C);
			ctx.waitTicks(20);
			float zoomed = ctx.computeOnClient(mc -> mc.gameRenderer.mainCamera().getFov());
			check(zoomed < before / 3, "zoom: " + before + " -> " + zoomed);
			ctx.getInput().releaseKey(InputConstants.KEY_C);

			ctx.getInput().pressKey(InputConstants.KEY_RSHIFT);
			ctx.waitForScreen(HudScreen.class);
			ctx.waitTicks(2);
			ctx.takeScreenshot("panel-uklad");
			// Przeciągnięcie modułu FPS.
			var fps = LisekHud.MODULES.getFirst();
			int[] at = ctx.computeOnClient(mc -> {
				int s = mc.getWindow().getGuiScale();
				return new int[] {(fps.left(mc.getWindow().getGuiScaledWidth()) + 6) * s, (fps.top(mc.getWindow().getGuiScaledHeight()) + 6) * s};
			});
			float x0 = fps.cfg.x;
			ctx.getInput().setCursorPos(at[0], at[1]);
			ctx.waitTick();
			ctx.getInput().holdMouse(InputConstants.MOUSE_BUTTON_LEFT);
			ctx.waitTick();
			ctx.getInput().moveCursor(250, 220);
			ctx.waitTicks(2);
			ctx.getInput().releaseMouse(InputConstants.MOUSE_BUTTON_LEFT);
			ctx.waitTick();
			check(fps.cfg.x > x0 + 0.05f, "przeciąganie: " + x0 + " -> " + fps.cfg.x);
			float s0 = fps.cfg.scale;
			ctx.getInput().scroll(1);
			ctx.waitTick();
			check(fps.cfg.scale > s0, "skalowanie");

			this.tab(ctx, 1, "panel-moduly");
			this.tab(ctx, 2, "panel-mody");
			this.tab(ctx, 3, "panel-znajomi");
			ctx.getInput().pressKey(InputConstants.KEY_RSHIFT);
			ctx.waitTicks(2);
			check(ctx.computeOnClient(mc -> mc.gui.screen() == null), "prawy Shift zamyka panel");

			this.panels(ctx, world.getServer());
			ctx.runOnClient(mc -> LisekHud.hitboxes.cfg.on = true);
			world.getServer().runCommand("execute as @p at @s run summon minecraft:pig ^2 ^ ^3 {NoAI:1b}");
			String friend = System.getenv("LISEK_TEST_FRIEND");
			if (friend != null) this.social(ctx, friend);
			ctx.runOnClient(mc -> mc.options.setCameraType(CameraType.THIRD_PERSON_BACK));
			ctx.waitTicks(80);
			check(ctx.computeOnClient(mc -> mc.debugEntries.isCurrentlyEnabled(DebugScreenEntries.ENTITY_HITBOXES)), "hitboxy włączone");
			ctx.takeScreenshot("kosmetyki-hitbox");
			// Zrzuty API testowego pomijają linie pomocnicze, więc hitboxy zapisuje zwykły F2.
			ctx.getInput().pressKey(InputConstants.KEY_F2);
			ctx.waitTicks(20);
		}
	}

	/** Klawisze, efekty, zbroja oraz combo i zasięg po prawdziwym ciosie potwierdzonym przez serwer. */
	private void panels(ClientGameTestContext ctx, net.fabricmc.fabric.api.client.gametest.v1.context.TestServerContext server) {
		for (var m : LisekHud.MODULES) if (NEW.contains(m.id)) m.cfg.on = true;
		server.runCommand("item replace entity @p armor.head with diamond_helmet[damage=340]");
		server.runCommand("item replace entity @p armor.chest with iron_chestplate");
		server.runCommand("effect give @p minecraft:speed 90 1");
		server.runCommand("execute as @p at @s run summon minecraft:pig ^ ^ ^2 {NoAI:1b,Tags:[\"cel\"]}");
		ctx.runOnClient(mc -> mc.player.setXRot(30));
		ctx.waitTicks(15);
		ctx.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
		ctx.waitTicks(10);
		check(ctx.computeOnClient(mc -> Hits.combo()) == 1, "combo po jednym ciosie");
		double reach = ctx.computeOnClient(mc -> Hits.reach());
		check(reach > 0.5 && reach < 4, "zasięg: " + reach);
		ctx.getInput().holdKey(InputConstants.KEY_LSHIFT);
		ctx.getInput().holdKey(InputConstants.KEY_W);
		ctx.waitTicks(2);
		ctx.takeScreenshot("nowe-moduly");
		ctx.getInput().releaseKey(InputConstants.KEY_W);
		ctx.getInput().releaseKey(InputConstants.KEY_LSHIFT);
		server.runCommand("damage @p 1 minecraft:mob_attack by @e[tag=cel,limit=1]");
		ctx.waitTicks(5);
		check(ctx.computeOnClient(mc -> Hits.combo()) == 0, "otrzymany cios zeruje combo");
		server.runCommand("tp @e[tag=cel] 0 -200 0");
		ctx.runOnClient(mc -> mc.player.setXRot(0));
	}

	private void tab(ClientGameTestContext ctx, int n, String name) {
		ctx.runOnClient(mc -> HudScreen.open(n));
		ctx.waitTicks(3);
		ctx.takeScreenshot(name);
	}

	/** Drugi gracz stoi 60 bloków przed kamerą i udostępnia pozycję przez prawdziwy serwer społeczności. */
	private void social(ClientGameTestContext ctx, String token) {
		ctx.waitFor(mc -> Social.online() && !Social.friends.isEmpty(), 200);
		double[] at = ctx.computeOnClient(mc -> {
			var v = mc.player.position().add(mc.player.getLookAngle().multiply(60, 0, 60));
			return new double[] {v.x, v.y, v.z};
		});
		try (var http = HttpClient.newHttpClient()) {
			WebSocket ws = http.newWebSocketBuilder().header("Authorization", "Bearer " + token)
				.buildAsync(URI.create(System.getenv("LISEK_SOCIAL_URL").replaceFirst("^http", "ws") + "/ws"), new WebSocket.Listener() {}).join();
			String srv = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest("test".getBytes()));
			for (int i = 0; i < 6; i++) {
				ws.sendText("{\"t\":\"pos\",\"server\":\"" + srv + "\",\"dim\":\"minecraft:overworld\",\"x\":" + at[0] + ",\"y\":" + at[1] + ",\"z\":" + at[2] + "}", true).join();
				ctx.waitTicks(10);
			}
			String me = ctx.computeOnClient(mc -> mc.player.getUUID().toString());
			String list = http.send(java.net.http.HttpRequest.newBuilder(URI.create(System.getenv("LISEK_SOCIAL_URL") + "/friends")).header("Authorization", "Bearer " + token).build(),
				java.net.http.HttpResponse.BodyHandlers.ofString()).body();
			check(list.contains("\"address\":\"test\"") && list.contains("\"mc\":\"26.4.1\""), "znajomy widzi serwer do dołączenia: " + list);
			ws.sendText("{\"t\":\"chat\",\"to\":\"" + me + "\",\"text\":\"Hej z launchera\"}", true).join();
			ctx.waitFor(mc -> !Social.CHAT.isEmpty(), 100);
			ctx.takeScreenshot("znajomy-w-swiecie");
			ws.abort();
		} catch (java.security.NoSuchAlgorithmException | java.io.IOException | InterruptedException e) {
			throw new IllegalStateException(e);
		}
	}
}
