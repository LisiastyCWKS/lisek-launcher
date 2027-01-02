package dev.lisek.hud.test;

import com.mojang.blaze3d.platform.InputConstants;
import dev.lisek.hud.Config;
import dev.lisek.hud.Hits;
import dev.lisek.hud.HudScreen;
import dev.lisek.hud.LisekHud;
import dev.lisek.hud.Social;
import dev.lisek.hud.lobby.Lobby;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.security.MessageDigest;
import java.util.HexFormat;
import net.fabricmc.fabric.api.client.gametest.v1.FabricClientGameTest;
import net.fabricmc.fabric.api.client.gametest.v1.context.ClientGameTestContext;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.CameraType;
import net.minecraft.client.gui.screens.TitleScreen;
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
		this.lobby(ctx);
		if (System.getenv("LISEK_TEST_ONLY_MENU") != null) return;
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

	private static Lobby.Probe probe(ClientGameTestContext ctx) {
		return ctx.computeOnClient(mc -> Lobby.get().probe());
	}

	/** Najechanie na punkt podany w jednostkach interfejsu. */
	private static void point(ClientGameTestContext ctx, double x, double y) {
		int s = ctx.computeOnClient(mc -> mc.getWindow().getGuiScale());
		ctx.getInput().setCursorPos(x * s, y * s);
		ctx.waitTicks(2);
	}

	private static void press(ClientGameTestContext ctx, String text) {
		int[] at = ctx.computeOnClient(mc -> {
			for (var b : Screens.getWidgets(mc.gui.screen())) if (b.getMessage().getString().startsWith(text) && b.isActive()) return new int[] {b.getX() + b.getWidth() / 2, b.getY() + 10};
			throw new AssertionError("brak przycisku " + text);
		});
		point(ctx, at[0], at[1]);
		ctx.getInput().pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
		ctx.waitTicks(3);
	}

	/** Menu główne: wejście postaci, chodzenie, łapanie, emotki, krainy, ukrywanie i zwykłe menu po wyłączeniu. */
	private void lobby(ClientGameTestContext ctx) {
		var in = ctx.getInput();
		ctx.waitFor(mc -> mc.gui.screen() instanceof TitleScreen && mc.gui.overlay() == null, 600);
		ctx.waitTicks(25);
		ctx.takeScreenshot("menu-wejscie");
		ctx.waitFor(mc -> Lobby.get().probe().ready(), 400);
		ctx.waitTicks(20);
		point(ctx, 200, 40);
		ctx.waitTicks(20);
		ctx.takeScreenshot("menu-start");
		var a = probe(ctx);
		check(a.foxes() == 2 && a.quads() > 3000, "scena: " + a);

		in.holdKey(InputConstants.KEY_W);
		ctx.waitTicks(16);
		ctx.takeScreenshot("menu-chodzi");
		in.releaseKey(InputConstants.KEY_W);
		var b = probe(ctx);
		check(Math.hypot(b.x() - a.x(), b.z() - a.z()) > 1.5, "chodzenie: " + a + " -> " + b);
		in.holdKey(InputConstants.KEY_SPACE);
		ctx.waitTicks(4);
		check(!probe(ctx).grounded(), "skok");
		in.releaseKey(InputConstants.KEY_SPACE);
		in.holdKey(InputConstants.KEY_LSHIFT);
		ctx.waitTicks(20);
		check(probe(ctx).sneaking(), "kucanie");
		ctx.takeScreenshot("menu-kuca");
		in.releaseKey(InputConstants.KEY_LSHIFT);
		ctx.waitTicks(10);

		var c = probe(ctx);
		point(ctx, c.screenX(), c.screenY());
		c = probe(ctx);
		point(ctx, c.screenX(), c.screenY());
		in.holdMouse(InputConstants.MOUSE_BUTTON_LEFT);
		ctx.waitTicks(2);
		point(ctx, c.screenX() - 30, c.screenY() - 60);
		ctx.waitTicks(10);
		check(probe(ctx).carried() && probe(ctx).y() > c.y() + 0.5, "złapanie: " + probe(ctx));
		ctx.takeScreenshot("menu-zlapany");
		in.releaseMouse(InputConstants.MOUSE_BUTTON_LEFT);
		ctx.waitTicks(30);
		check(!probe(ctx).carried() && probe(ctx).grounded(), "upuszczenie");

		for (String e : new String[] {"Tańcz", "Klaszcz", "Usiądź"}) {
			press(ctx, "Emotki");
			if (e.equals("Tańcz")) ctx.takeScreenshot("menu-emotki");
			press(ctx, e);
			check(probe(ctx).emote() != null, "emotka " + e);
			ctx.waitTicks(12);
			ctx.takeScreenshot("menu-" + (e.equals("Tańcz") ? "taniec" : e.equals("Klaszcz") ? "klaszcze" : "siedzi"));
		}

		ctx.waitTicks(150);
		// Głaskanie: lis siedzi albo spaceruje, więc celujemy tuż przed kliknięciem.
		boolean petted = false;
		for (int i = 0; i < 12 && !petted; i++) {
			var f = probe(ctx);
			point(ctx, f.petX(), f.petY());
			in.pressMouse(InputConstants.MOUSE_BUTTON_LEFT);
			ctx.waitTicks(2);
			petted = probe(ctx).petted();
		}
		check(petted, "głaskanie lisa");
		ctx.takeScreenshot("menu-glaskanie");
		System.out.println("LISEK menu: " + probe(ctx));
		press(ctx, "Świat");
		for (int i = 0; i < 6; i++) {
			press(ctx, "Kraina");
			ctx.waitFor(mc -> Lobby.get().probe().ready(), 400);
			int want = i;
			check(probe(ctx).biome() == want, "kraina " + want + ": " + probe(ctx));
			if (i == 2 || i == 3) press(ctx, "Pora");
			ctx.waitTicks(30);
			ctx.takeScreenshot("menu-kraina-" + i);
		}
		press(ctx, "Pora");
		ctx.waitTicks(40);
		ctx.takeScreenshot("menu-noc");
		press(ctx, "Lisy");
		check(probe(ctx).foxes() == 0, "lisy wyłączone");
		press(ctx, "Lisy");
		ctx.runOnClient(mc -> {
			var l = Config.get().lobby;
			l.land = 0;
			l.time = 1;
			Social.friends = java.util.List.of(new Social.Friend("069a79f4-44e9-4726-a5be-fca90e38aaf5", "Ola", true, ""), new Social.Friend("853c80ef-3c37-49fd-aa49-938b674adae6", "Bartek", true, ""));
			Lobby.get().changed();
		});
		ctx.waitTicks(5);
		ctx.waitFor(mc -> Lobby.get().probe().ready(), 400);
		ctx.waitTicks(40);
		check(probe(ctx).guests() == 2, "znajomi obok");
		press(ctx, "Świat");
		ctx.waitTicks(20);
		ctx.takeScreenshot("menu-znajomi");
		in.pressKey(InputConstants.KEY_H);
		ctx.waitTicks(3);
		ctx.takeScreenshot("menu-ukryte");
		in.pressKey(InputConstants.KEY_ESCAPE);
		ctx.waitTicks(3);
		ctx.runOnClient(mc -> Social.friends = java.util.List.of());

		press(ctx, text(ctx, "menu.options"));
		check(!(ctx.computeOnClient(mc -> mc.gui.screen()) instanceof TitleScreen), "Opcje się otwierają");
		ctx.waitTicks(10);
		ctx.takeScreenshot("menu-opcje");
		in.pressKey(InputConstants.KEY_ESCAPE);
		ctx.waitForScreen(TitleScreen.class);
		in.resizeWindow(640, 480);
		ctx.waitTicks(30);
		ctx.takeScreenshot("menu-male");
		press(ctx, "Świat");
		ctx.waitTicks(15);
		ctx.takeScreenshot("menu-male-swiat");
		press(ctx, "Świat");
		in.resizeWindow(1920, 1080);
		ctx.waitTicks(30);
		ctx.takeScreenshot("menu-duze");
		System.out.println("LISEK duże: " + probe(ctx));
		in.pressKey(InputConstants.KEY_TAB);
		ctx.waitTicks(2);
		check(ctx.computeOnClient(mc -> mc.gui.screen().getFocused() != null), "Tab zaznacza przyciski");
		in.resizeWindow(854, 480);
		ctx.waitTicks(5);

		ctx.runOnClient(mc -> {
			LisekHud.lobby.cfg.on = false;
			mc.gui.setScreen(new TitleScreen());
		});
		ctx.waitTicks(10);
		ctx.takeScreenshot("menu-zwykle");
		ctx.runOnClient(mc -> {
			LisekHud.lobby.cfg.on = true;
			mc.gui.setScreen(new TitleScreen());
		});
		ctx.waitTicks(5);
		check(Lobby.active(), "scena działa do końca testu");
	}

	private static String text(ClientGameTestContext ctx, String key) {
		return ctx.computeOnClient(mc -> net.minecraft.network.chat.Component.translatable(key).getString());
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
