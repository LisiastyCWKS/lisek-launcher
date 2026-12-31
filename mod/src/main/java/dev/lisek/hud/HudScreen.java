package dev.lisek.hud;

import com.mojang.blaze3d.platform.InputConstants;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.fabricmc.loader.api.metadata.ModOrigin;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

/** Panel w grze: układ HUD, moduły, ustawienia innych modów i znajomi. */
public final class HudScreen extends Screen {
	private static final int BG = 0xF0161A21, CARD = 0xFF212733, HOVER = 0xFF2B3342, ACCENT = 0xFFF07B2E, TEXT = 0xFFF2F2F2, MUTED = 0xFF9BA5B5;
	private static final String[] TABS = {"Układ", "Moduły", "Mody", "Znajomi"};
	private static int tab;

	private record Hit(int x, int y, int w, int h, Runnable run) {}
	private final List<Hit> hits = new ArrayList<>();
	private List<ModContainer> mods = List.of();
	private Map<String, Object> modMenu = Map.of();
	private Module dragging;
	private double grabX, grabY;
	private int scroll;
	private String peer;
	private EditBox input;

	public HudScreen() {
		super(Component.literal("Lisek HUD"));
	}

	/** Otwiera panel na wskazanej karcie. */
	public static void open(int which) {
		tab = Math.clamp(which, 0, TABS.length - 1);
		Minecraft.getInstance().gui.setScreen(new HudScreen());
	}

	@Override
	protected void init() {
		this.mods = FabricLoader.getInstance().getAllMods().stream()
			.filter(m -> m.getContainingMod().isEmpty() && !m.getMetadata().containsCustomValue("fabric-api:module-lifecycle") && m.getOrigin().getKind() == ModOrigin.Kind.PATH && !m.getMetadata().getType().equals("builtin"))
			.sorted(Comparator.comparing(m -> m.getMetadata().getName().toLowerCase())).toList();
		this.modMenu = modMenuEntries();
		String old = this.input == null ? "" : this.input.getValue();
		this.input = new EditBox(this.font, this.px() + 130, this.py() + this.ph() - 24, this.pw() - 138, 16, Component.literal("Wiadomość"));
		this.input.setMaxLength(500);
		this.input.setHint(Component.literal("Napisz wiadomość"));
		this.input.setValue(old);
		this.addRenderableWidget(this.input);
		this.sync();
	}

	private void sync() {
		this.input.setVisible(tab == 3 && this.peer != null);
		if (!this.input.isVisible()) this.setFocused(null);
	}

	private int pw() {
		return Math.min(380, this.width - 20);
	}

	private int ph() {
		return Math.min(230, this.height - 50);
	}

	private int px() {
		return (this.width - this.pw()) / 2;
	}

	private int py() {
		return (this.height - this.ph()) / 2 + 10;
	}

	/** Ekrany ustawień innych modów udostępniane dla Mod Menu. Refleksja, bo Mod Menu jest opcjonalne. */
	private static Map<String, Object> modMenuEntries() {
		Map<String, Object> out = new HashMap<>();
		if (!FabricLoader.getInstance().isModLoaded("modmenu")) return out;
		for (var c : FabricLoader.getInstance().getEntrypointContainers("modmenu", Object.class)) {
			try {
				Object f = Class.forName("com.terraformersmc.modmenu.api.ModMenuApi").getMethod("getModConfigScreenFactory").invoke(c.getEntrypoint());
				if (f != null) out.put(c.getProvider().getMetadata().getId(), f);
			} catch (Throwable e) {
				LisekHud.LOG.debug("Brak ustawień moda {}", c.getProvider().getMetadata().getId(), e);
			}
		}
		return out;
	}

	private void openConfig(Object factory) {
		try {
			Method m = Class.forName("com.terraformersmc.modmenu.api.ConfigScreenFactory").getMethod("create", Screen.class);
			if (m.invoke(factory, this) instanceof Screen s) this.minecraft.gui.setScreen(s);
		} catch (Throwable e) {
			LisekHud.LOG.warn("Nie udało się otworzyć ustawień moda", e);
		}
	}

	@Override
	public void extractBackground(GuiGraphicsExtractor g) {
		if (tab != 0) g.fill(0, 0, this.width, this.height, 0x60000000);
		this.drawPanel(g);
	}

	private void drawPanel(GuiGraphicsExtractor g) {
		var win = this.minecraft.getWindow();
		double mx = this.minecraft.mouseHandler.getScaledXPos(win), my = this.minecraft.mouseHandler.getScaledYPos(win);
		this.hits.clear();
		if (tab == 0) {
			for (Module m : LisekHud.MODULES) {
				if (!m.movable() || !m.cfg.on) continue;
				m.draw(g, true);
				int w = Math.round(m.w * m.cfg.scale), h = Math.round(m.h * m.cfg.scale);
				g.outline(m.left(this.width) - 1, m.top(this.height) - 1, w + 2, h + 2, m == this.dragging || over(m, mx, my) ? ACCENT : 0x80FFFFFF);
			}
			g.centeredText(this.font, "Przeciągnij, aby przesunąć. Kółko myszy zmienia rozmiar.", this.width / 2, this.height / 2 + 16, TEXT);
		}
		int tw = 60, x0 = this.width / 2 - tw * TABS.length / 2, ty = tab == 0 ? this.height / 2 - 9 : this.py() - 22;
		for (int i = 0; i < TABS.length; i++) {
			int n = i, x = x0 + i * tw;
			boolean hov = in(mx, my, x, ty, tw - 2, 18);
			g.fill(x, ty, x + tw - 2, ty + 18, i == tab ? ACCENT : hov ? HOVER : BG);
			g.text(this.font, TABS[i], x + (tw - 2 - this.font.width(TABS[i])) / 2, ty + 5, i == tab ? 0xFF16110D : TEXT, i != tab);
			this.hits.add(new Hit(x, ty, tw - 2, 18, () -> {
				tab = n;
				this.scroll = 0;
				this.sync();
			}));
		}
		if (tab == 0) return;
		int x = this.px(), y = this.py(), w = this.pw(), h = this.ph();
		g.fill(x, y, x + w, y + h, BG);
		switch (tab) {
			case 1 -> this.modules(g, x, y, w, h, mx, my);
			case 2 -> this.modList(g, x, y, w, h, mx, my);
			default -> this.social(g, x, y, w, h, mx, my);
		}
	}

	private void modules(GuiGraphicsExtractor g, int x, int y, int w, int h, double mx, double my) {
		int rows = LisekHud.MODULES.size() + 3;
		this.scroll = Math.clamp(this.scroll, 0, Math.max(0, rows * 26 - h + 12));
		g.enableScissor(x, y, x + w, y + h);
		int ry = y + 6 - this.scroll;
		for (Module m : LisekHud.MODULES) {
			this.row(g, x + 6, ry, w - 12, m.name, m.about, mx, my);
			int sx = x + w - 38;
			g.fill(sx, ry + 6, sx + 24, ry + 18, m.cfg.on ? ACCENT : 0xFF454F61);
			g.fill(m.cfg.on ? sx + 13 : sx + 1, ry + 7, m.cfg.on ? sx + 23 : sx + 11, ry + 17, TEXT);
			this.hit(x + 6, ry, w - 12, 24, y, h, () -> {
				m.cfg.on = !m.cfg.on;
				Config.get().save();
			});
			ry += 26;
		}
		Config c = Config.get();
		this.stepper(g, x, ry, w, y, h, "Długość celownika", "" + c.crosshairSize, mx, my, d -> c.crosshairSize = Math.clamp(c.crosshairSize + d, 1, 20));
		this.stepper(g, x, ry + 26, w, y, h, "Odstęp celownika", "" + c.crosshairGap, mx, my, d -> c.crosshairGap = Math.clamp(c.crosshairGap + d, 0, 10));
		this.stepper(g, x, ry + 52, w, y, h, "Siła zoomu", Math.round(c.zoom * 10) / 10f + "×", mx, my, d -> c.zoom = Math.clamp(c.zoom + d * 0.5f, 1.5f, 20));
		g.disableScissor();
	}

	private void stepper(GuiGraphicsExtractor g, int x, int ry, int w, int y, int h, String name, String value, double mx, double my, java.util.function.IntConsumer change) {
		this.row(g, x + 6, ry, w - 12, name, "", mx, my);
		int sx = x + w - 74;
		for (int d : new int[] {-1, 1}) {
			int bx = d < 0 ? sx : sx + 46;
			g.fill(bx, ry + 5, bx + 14, ry + 19, in(mx, my, bx, ry + 5, 14, 14) ? ACCENT : 0xFF454F61);
			g.centeredText(this.font, d < 0 ? "-" : "+", bx + 7, ry + 8, TEXT);
			this.hit(bx, ry + 5, 14, 14, y, h, () -> {
				change.accept(d);
				Config.get().save();
			});
		}
		g.centeredText(this.font, value, sx + 30, ry + 8, TEXT);
	}

	private void modList(GuiGraphicsExtractor g, int x, int y, int w, int h, double mx, double my) {
		this.scroll = Math.clamp(this.scroll, 0, Math.max(0, this.mods.size() * 26 - h + 28));
		boolean mm = FabricLoader.getInstance().isModLoaded("modmenu");
		g.text(this.font, mm ? "Kliknij mod z napisem „Ustawienia”" : "Zainstaluj Mod Menu, aby otwierać stąd ustawienia modów", x + 8, y + 6, MUTED);
		g.enableScissor(x, y + 18, x + w, y + h);
		int ry = y + 20 - this.scroll;
		for (ModContainer m : this.mods) {
			var meta = m.getMetadata();
			this.row(g, x + 6, ry, w - 12, meta.getName(), meta.getVersion().getFriendlyString(), mx, my);
			Object f = this.modMenu.get(meta.getId());
			boolean own = meta.getId().equals("lisek_hud");
			if (f != null || own) {
				g.text(this.font, "Ustawienia", x + w - 14 - this.font.width("Ustawienia"), ry + 8, ACCENT);
				this.hit(x + 6, ry, w - 12, 24, y + 18, h - 18, () -> {
					if (own) tab = 1;
					else this.openConfig(f);
				});
			}
			ry += 26;
		}
		g.disableScissor();
	}

	private void social(GuiGraphicsExtractor g, int x, int y, int w, int h, double mx, double my) {
		if (!Social.online()) {
			g.centeredText(this.font, Social.configured() ? "Łączenie z serwerem społeczności…" : "Połącz się ze społecznością w launcherze", x + w / 2, y + h / 2 - 4, MUTED);
			return;
		}
		var list = Social.friends;
		if (list.isEmpty()) g.centeredText(this.font, "Dodaj znajomych w launcherze", x + w / 2, y + h / 2 - 4, MUTED);
		int ry = y + 6;
		for (var f : list) {
			if (ry + 24 > y + h) break;
			boolean sel = f.uuid().equals(this.peer);
			g.fill(x + 6, ry, x + 122, ry + 24, sel || in(mx, my, x + 6, ry, 116, 24) ? HOVER : CARD);
			g.fill(x + 11, ry + 5, x + 15, ry + 9, f.online() ? 0xFF4CC38A : 0xFF5B6576);
			g.text(this.font, f.name(), x + 20, ry + 3, TEXT);
			g.text(this.font, this.font.plainSubstrByWidth(f.online() ? f.detail() : "Offline", 98), x + 20, ry + 13, MUTED);
			this.hits.add(new Hit(x + 6, ry, 116, 24, () -> {
				this.peer = f.uuid();
				this.sync();
				this.setFocused(this.input);
			}));
			ry += 26;
		}
		if (this.peer == null) return;
		int my2 = y + h - 38;
		var chat = Social.CHAT;
		for (int i = chat.size() - 1; i >= 0 && my2 > y + 4; i--) {
			var m = chat.get(i);
			if (!m.peer().equals(this.peer)) continue;
			var parts = this.font.split(Component.literal((m.mine() ? "Ty: " : "") + m.text()), w - 144);
			for (int k = parts.size() - 1; k >= 0 && my2 > y + 4; k--) {
				g.text(this.font, parts.get(k), x + 132, my2, m.mine() ? MUTED : TEXT);
				my2 -= 10;
			}
			my2 -= 2;
		}
	}

	private void row(GuiGraphicsExtractor g, int x, int y, int w, String name, String about, double mx, double my) {
		g.fill(x, y, x + w, y + 24, in(mx, my, x, y, w, 24) ? HOVER : CARD);
		if (about.isEmpty()) {
			g.text(this.font, name, x + 6, y + 8, TEXT);
			return;
		}
		g.text(this.font, name, x + 6, y + 3, TEXT);
		g.text(this.font, this.font.plainSubstrByWidth(about, w - 80), x + 6, y + 13, MUTED);
	}

	/** Dodaje obszar kliknięcia przycięty do widocznej części listy. */
	private void hit(int x, int y, int w, int h, int clipY, int clipH, Runnable r) {
		int a = Math.max(y, clipY), b = Math.min(y + h, clipY + clipH);
		if (b > a) this.hits.add(new Hit(x, a, w, b - a, r));
	}

	private static boolean in(double mx, double my, int x, int y, int w, int h) {
		return mx >= x && my >= y && mx < x + w && my < y + h;
	}

	private boolean over(Module m, double mx, double my) {
		return in(mx, my, m.left(this.width), m.top(this.height), Math.round(m.w * m.cfg.scale), Math.round(m.h * m.cfg.scale));
	}

	private Module at(double mx, double my) {
		if (tab == 0) for (Module m : LisekHud.MODULES.reversed()) if (m.movable() && m.cfg.on && this.over(m, mx, my)) return m;
		return null;
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent e, boolean twice) {
		if (super.mouseClicked(e, twice)) return true;
		if (!e.isLeftMouse()) return false;
		for (Hit h : List.copyOf(this.hits).reversed()) {
			if (in(e.x(), e.y(), h.x, h.y, h.w, h.h)) {
				h.run.run();
				return true;
			}
		}
		this.dragging = this.at(e.x(), e.y());
		if (this.dragging == null) return false;
		this.grabX = e.x() - this.dragging.left(this.width);
		this.grabY = e.y() - this.dragging.top(this.height);
		return true;
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent e, double dx, double dy) {
		if (this.dragging == null) return super.mouseDragged(e, dx, dy);
		this.dragging.moveTo(e.x() - this.grabX, e.y() - this.grabY, this.width, this.height);
		return true;
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent e) {
		if (this.dragging != null) {
			this.dragging = null;
			Config.get().save();
		}
		return super.mouseReleased(e);
	}

	@Override
	public boolean mouseScrolled(double mx, double my, double sx, double sy) {
		Module m = this.at(mx, my);
		if (m != null) m.cfg.scale = Math.clamp(m.cfg.scale + (sy > 0 ? 0.1f : -0.1f), 0.5f, 3);
		else this.scroll -= (int) (sy * 20);
		return true;
	}

	@Override
	public boolean keyPressed(KeyEvent e) {
		if (this.input.isFocused() && (e.key() == InputConstants.KEY_RETURN || e.key() == InputConstants.KEY_NUMPADENTER)) {
			String t = this.input.getValue().strip();
			if (!t.isEmpty() && this.peer != null) Social.chat(this.peer, t);
			this.input.setValue("");
			return true;
		}
		if (!this.input.isFocused() && e.key() == InputConstants.KEY_RSHIFT) {
			this.onClose();
			return true;
		}
		return super.keyPressed(e);
	}

	@Override
	public void removed() {
		Config.get().save();
	}

	@Override
	public boolean isPauseScreen() {
		return false;
	}
}
