package dev.lisek.hud.test;

import com.mojang.blaze3d.platform.InputConstants;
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
			ws.sendText("{\"t\":\"chat\",\"to\":\"" + me + "\",\"text\":\"Hej z launchera\"}", true).join();
			ctx.waitFor(mc -> !Social.CHAT.isEmpty(), 100);
			ctx.takeScreenshot("znajomy-w-swiecie");
			ws.abort();
		} catch (java.security.NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}
}
