package dev.lisek.hud;

import com.mojang.blaze3d.platform.InputConstants;
import dev.lisek.hud.lobby.Title;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.LivingEntityRenderLayerRegistrationCallback;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.debug.DebugScreenEntries;
import net.minecraft.client.gui.components.debug.DebugScreenEntryStatus;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Mth;
import net.minecraft.world.item.ItemStack;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class LisekHud implements ClientModInitializer {
	public static final Logger LOG = LoggerFactory.getLogger("Lisek HUD");
	public static final List<Module> MODULES = new ArrayList<>();
	public static Module zoom, crosshair, hitboxes, friends, lobby;
	private static KeyMapping menuKey, zoomKey;
	private static float zoomNow = 1;
	private static boolean hitboxesApplied;

	public static Identifier id(String path) {
		return Identifier.fromNamespaceAndPath("lisek_hud", path);
	}

	@Override
	public void onInitializeClient() {
		Minecraft mc = Minecraft.getInstance();
		add("fps", "FPS", "Klatki na sekundę", true, 0.005f, 0.01f, () -> List.of(mc.getFps() + " FPS"));
		add("coords", "Koordynaty", "Pozycja i wymiar", true, 0.005f, 0.08f, () -> coords(mc));
		add("ping", "Ping", "Opóźnienie serwera", true, 0.005f, 0.2f, () -> ping(mc));
		add("cps", "CPS", "Kliknięcia na sekundę", true, 0.005f, 0.27f, () -> List.of(Cps.count(true) + " | " + Cps.count(false) + " CPS"));
		add("compass", "Kompas", "Kierunek patrzenia", true, 0.5f, 0.01f, () -> compass(mc));
		add("cooldowns", "Cooldowny", "Przedmioty w trakcie odnowienia", true, 0.995f, 0.5f, () -> cooldowns(mc));
		panel("keys", "Klawisze", "Ruch, skok i przyciski myszy", 0.005f, 0.62f, new Panels.Keys());
		panel("effects", "Efekty", "Mikstury z poziomem i czasem", 0.995f, 0.2f, new Panels.Effects());
		panel("armor", "Stan zbroi", "Pozostała wytrzymałość zbroi i przedmiotu", 0.995f, 0.85f, new Panels.Armor());
		add("combo", "Combo", "Trafienia z rzędu bez otrzymania ciosu", false, 0.5f, 0.62f, Hits::comboLines);
		add("reach", "Zasięg ciosu", "Odległość ostatniego trafienia w kratkach", false, 0.5f, 0.68f, Hits::reachLines);
		zoom = add("zoom", "Zoom", "Przytrzymaj C, kółko zmienia zbliżenie", true, 0, 0, null);
		crosshair = add("crosshair", "Własny celownik", "Krzyżyk o regulowanym rozmiarze", false, 0, 0, null);
		hitboxes = add("hitboxes", "Hitboxy", "Obrys trafienia stworzeń i graczy", false, 0, 0, null);
		friends = add("friends", "Znajomi w świecie", "Nick i odległość znajomych, którzy to udostępniają", true, 0, 0, null);
		lobby = add("lobby", "Menu z postacią", "Własna kraina i postać w menu głównym", true, 0, 0, null);

		KeyMapping.Category cat = KeyMapping.Category.register(id("main"));
		menuKey = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.lisek_hud.menu", InputConstants.KEY_RSHIFT, cat));
		zoomKey = KeyMappingHelper.registerKeyMapping(new KeyMapping("key.lisek_hud.zoom", InputConstants.KEY_C, cat));

		HudElementRegistry.attachElementBefore(VanillaHudElements.CHAT, id("hud"), LisekHud::drawHud);
		HudElementRegistry.replaceElement(VanillaHudElements.CROSSHAIR, old -> g -> {
			if (crosshair.cfg.on && mc.options.getCameraType().isFirstPerson()) drawCrosshair(g);
			else old.extractRenderState(g);
		});
		LivingEntityRenderLayerRegistrationCallback.EVENT.register((type, renderer, helper, ctx) -> {
			if (renderer instanceof AvatarRenderer<?> r) helper.register(new HatLayer(r));
		});
		ClientTickEvents.END_CLIENT_TICK.register(LisekHud::tick);
		ClientLifecycleEvents.CLIENT_STOPPING.register(c -> {
			Config.get().save();
			Social.stop();
		});
		Title.register();
		Social.start();
		LOG.info("Lisek HUD gotowy, modułów: {}", MODULES.size());
	}

	private static Module add(String id, String name, String about, boolean on, float x, float y, java.util.function.Supplier<List<String>> lines) {
		Module m = new Module(id, name, about, on, x, y, lines, null);
		MODULES.add(m);
		return m;
	}

	private static void panel(String id, String name, String about, float x, float y, Module.Panel p) {
		MODULES.add(new Module(id, name, about, false, x, y, null, p));
	}

	private static void tick(Minecraft mc) {
		while (menuKey.consumeClick()) {
			if (mc.gui.screen() == null) mc.gui.setScreen(new HudScreen());
		}
		if (hitboxes.cfg.on != hitboxesApplied) {
			hitboxesApplied = hitboxes.cfg.on;
			mc.debugEntries.setStatus(DebugScreenEntries.ENTITY_HITBOXES, hitboxesApplied ? DebugScreenEntryStatus.ALWAYS_ON : DebugScreenEntryStatus.NEVER);
		}
		Social.tick(mc);
	}

	public static boolean zooming() {
		return zoom != null && zoom.cfg.on && zoomKey.isDown() && Minecraft.getInstance().gui.screen() == null;
	}

	/** Wywoływane raz na klatkę przy liczeniu pola widzenia; płynnie dochodzi do celu. */
	public static float zoomFactor() {
		float target = zooming() ? Config.get().zoom : 1;
		zoomNow += (target - zoomNow) * 0.35f;
		if (Math.abs(zoomNow - target) < 0.01f) zoomNow = target;
		return zoomNow;
	}

	public static float currentZoom() {
		return zoomNow;
	}

	public static void scrollZoom(double d) {
		Config c = Config.get();
		c.zoom = Math.clamp(c.zoom * (d > 0 ? 1.15f : 1 / 1.15f), 1.5f, 20);
	}

	private static List<String> coords(Minecraft mc) {
		if (mc.player == null) return List.of();
		var p = mc.player;
		String dim = p.level().dimension().identifier().getPath().replace('_', ' ');
		return List.of(String.format(Locale.ROOT, "XYZ %.1f / %.1f / %.1f", p.getX(), p.getY(), p.getZ()), dim);
	}

	private static List<String> ping(Minecraft mc) {
		if (mc.player == null || mc.getConnection() == null) return List.of();
		var i = mc.getConnection().getPlayerInfo(mc.player.getUUID());
		return i == null ? List.of() : List.of(i.getLatency() + " ms");
	}

	private static final String[] DIRS = {"S", "SW", "W", "NW", "N", "NE", "E", "SE"};

	private static List<String> compass(Minecraft mc) {
		if (mc.player == null) return List.of();
		float yaw = Mth.wrapDegrees(mc.player.getYRot());
		int here = Math.floorMod(Math.round(yaw / 45), 8);
		int deg = Math.floorMod(Math.round(yaw + 180), 360);
		return List.of(DIRS[(here + 7) % 8] + "  ·  [" + DIRS[here] + " " + deg + "°]  ·  " + DIRS[(here + 1) % 8]);
	}

	private static List<String> cooldowns(Minecraft mc) {
		if (mc.player == null) return List.of();
		List<String> out = new ArrayList<>();
		var cd = mc.player.getCooldowns();
		var seen = new java.util.HashSet<Identifier>();
		for (int i = 0; i < mc.player.getInventory().getContainerSize(); i++) {
			ItemStack s = mc.player.getInventory().getItem(i);
			if (s.isEmpty() || !cd.isOnCooldown(s) || !seen.add(cd.getCooldownGroup(s))) continue;
			float sec = Cooldowns.remaining(cd, s);
			out.add(s.getHoverName().getString() + "  " + String.format(Locale.ROOT, "%.1f s", sec));
			if (out.size() == 6) break;
		}
		return out;
	}

	private static void drawHud(GuiGraphicsExtractor g) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.gui.hud.isHidden() || mc.debugEntries.isOverlayVisible() || mc.gui.screen() instanceof HudScreen) return;
		if (friends.cfg.on) Social.drawFriends(g);
		for (Module m : MODULES) if (m.movable() && m.cfg.on) m.draw(g, false);
	}

	private static void drawCrosshair(GuiGraphicsExtractor g) {
		Config c = Config.get();
		int x = g.guiWidth() / 2, y = g.guiHeight() / 2, a = c.crosshairGap, b = a + c.crosshairSize, col = 0xFFFFFFFF;
		g.fill(x - b, y, x - a, y + 1, col);
		g.fill(x + a + 1, y, x + b + 1, y + 1, col);
		g.fill(x, y - b, x + 1, y - a, col);
		g.fill(x, y + a + 1, x + 1, y + b + 1, col);
	}
}
