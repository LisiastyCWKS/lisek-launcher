package dev.lisek.hud;

import java.util.List;
import java.util.function.Supplier;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/** Moduł HUD. `lines` daje treść paneli tekstowych; przełączniki bez panelu mają `null`. */
public final class Module {
	/** Własny wygląd modułu. `layout` ustala rozmiar i mówi, czy jest co pokazać. */
	interface Panel {
		boolean layout(Module m);

		void paint(GuiGraphicsExtractor g);
	}

	public final String id, name, about;
	public final Config.Entry cfg;
	private final Supplier<List<String>> lines;
	private final Panel panel;
	public int w = 40, h = 13;

	Module(String id, String name, String about, boolean on, float x, float y, Supplier<List<String>> lines, Panel panel) {
		this.id = id;
		this.name = name;
		this.about = about;
		this.lines = lines;
		this.panel = panel;
		this.cfg = Config.get().entry(id, on, x, y);
	}

	public boolean movable() {
		return this.lines != null || this.panel != null;
	}

	public int left(int screen) {
		return Math.round(this.cfg.x * Math.max(0, screen - this.w * this.cfg.scale));
	}

	public int top(int screen) {
		return Math.round(this.cfg.y * Math.max(0, screen - this.h * this.cfg.scale));
	}

	public void moveTo(double left, double top, int sw, int sh) {
		this.cfg.x = (float) Math.clamp(left / Math.max(1, sw - this.w * this.cfg.scale), 0, 1);
		this.cfg.y = (float) Math.clamp(top / Math.max(1, sh - this.h * this.cfg.scale), 0, 1);
	}

	public void draw(GuiGraphicsExtractor g, boolean editing) {
		if (this.panel != null && this.panel.layout(this)) {
			g.pose().pushMatrix();
			g.pose().translate(this.left(g.guiWidth()), this.top(g.guiHeight()));
			g.pose().scale(this.cfg.scale, this.cfg.scale);
			this.panel.paint(g);
			g.pose().popMatrix();
			return;
		}
		List<String> text = this.panel != null ? List.of() : this.lines.get();
		if (text.isEmpty()) {
			if (!editing) return;
			text = List.of(this.name);
		}
		var font = Minecraft.getInstance().font;
		int width = 0;
		for (String s : text) width = Math.max(width, font.width(s));
		this.w = width + 8;
		this.h = text.size() * 10 + 5;
		g.pose().pushMatrix();
		g.pose().translate(this.left(g.guiWidth()), this.top(g.guiHeight()));
		g.pose().scale(this.cfg.scale, this.cfg.scale);
		g.fill(0, 0, this.w, this.h, 0x90101318);
		int y = 3;
		for (String s : text) {
			g.text(font, s, 4, y, 0xFFF2F2F2);
			y += 10;
		}
		g.pose().popMatrix();
	}
}
