package dev.lisek.hud;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.Hud;
import net.minecraft.client.gui.GuiPipeline;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.effect.MobEffectUtil;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;

/** Moduły rysowane inaczej niż zwykły panel tekstowy. */
final class Panels {
	private static final int BG = 0x90101318, TEXT = 0xFFF2F2F2;
	private static final EquipmentSlot[] SLOTS = {EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET, EquipmentSlot.MAINHAND};

	/** Klawisze ruchu, przyciski myszy i skok. Nazwy pochodzą z ustawień sterowania gracza. */
	static final class Keys implements Module.Panel {
		private static final int K = 18, STEP = 20;

		@Override
		public boolean layout(Module m) {
			m.w = STEP * 3 - 2;
			m.h = STEP * 3 + 12;
			return true;
		}

		@Override
		public void paint(GuiGraphicsExtractor g) {
			var o = Minecraft.getInstance().options;
			key(g, o.keyUp, STEP, 0, K, K);
			key(g, o.keyLeft, 0, STEP, K, K);
			key(g, o.keyDown, STEP, STEP, K, K);
			key(g, o.keyRight, STEP * 2, STEP, K, K);
			box(g, "LPM", o.keyAttack.isDown(), 0, STEP * 2, 28, K);
			box(g, "PPM", o.keyUse.isDown(), 30, STEP * 2, 28, K);
			box(g, "", o.keyJump.isDown(), 0, STEP * 3, STEP * 3 - 2, 12);
			g.fill(18, STEP * 3 + 5, 40, STEP * 3 + 7, o.keyJump.isDown() ? 0xFF16110D : TEXT);
		}

		private static void key(GuiGraphicsExtractor g, KeyMapping k, int x, int y, int w, int h) {
			box(g, Minecraft.getInstance().font.plainSubstrByWidth(k.getTranslatedKeyMessage().getString(), w - 2), k.isDown(), x, y, w, h);
		}

		private static void box(GuiGraphicsExtractor g, String s, boolean down, int x, int y, int w, int h) {
			var font = Minecraft.getInstance().font;
			g.fill(x, y, x + w, y + h, down ? 0xE0F2F2F2 : BG);
			g.text(font, s, x + (w - font.width(s) + 1) / 2, y + (h - 8) / 2, down ? 0xFF16110D : TEXT, !down);
		}
	}

	/** Aktywne efekty z ikoną, poziomem i czasem. */
	static final class Effects implements Module.Panel {
		private record Row(MobEffectInstance e, String name, String time) {}
		private List<Row> rows = List.of();

		@Override
		public boolean layout(Module m) {
			Minecraft mc = Minecraft.getInstance();
			if (mc.player == null) return false;
			List<Row> out = new ArrayList<>();
			int w = 0;
			for (MobEffectInstance e : mc.player.getActiveEffects().stream().sorted().toList()) {
				if (!e.showIcon()) continue;
				Row r = new Row(e, e.getEffect().value().getDisplayName().getString() + (e.getAmplifier() > 0 ? " " + (e.getAmplifier() + 1) : ""),
					MobEffectUtil.formatDuration(e, 1, mc.level.tickRateManager().tickrate()).getString());
				w = Math.max(w, Math.max(mc.font.width(r.name), mc.font.width(r.time)));
				out.add(r);
				if (out.size() == 8) break;
			}
			this.rows = out;
			m.w = w + 30;
			m.h = out.size() * 22 + 2;
			return !out.isEmpty();
		}

		@Override
		public void paint(GuiGraphicsExtractor g) {
			var font = Minecraft.getInstance().font;
			int w = 0;
			for (Row r : this.rows) w = Math.max(w, Math.max(font.width(r.name), font.width(r.time)));
			g.fill(0, 0, w + 30, this.rows.size() * 22 + 2, BG);
			int y = 3;
			for (Row r : this.rows) {
				g.blitSprite(GuiPipeline.TEXTURED, Hud.getMobEffectSprite(r.e.getEffect()), 4, y, 18, 18);
				g.text(font, r.name, 26, y, TEXT);
				g.text(font, r.time, 26, y + 10, 0xFFB9C1CE);
				y += 22;
			}
		}
	}

	/** Zbroja i trzymany przedmiot wraz z pozostałą wytrzymałością. */
	static final class Armor implements Module.Panel {
		private List<ItemStack> items = List.of();

		@Override
		public boolean layout(Module m) {
			Minecraft mc = Minecraft.getInstance();
			if (mc.player == null) return false;
			List<ItemStack> out = new ArrayList<>();
			for (EquipmentSlot s : SLOTS) {
				ItemStack i = mc.player.getItemBySlot(s);
				if (!i.isEmpty() && i.isDamageableItem()) out.add(i);
			}
			this.items = out;
			int w = 0;
			for (ItemStack i : out) w = Math.max(w, mc.font.width(left(i)));
			m.w = w + 27;
			m.h = out.size() * 18 + 2;
			return !out.isEmpty();
		}

		private static String left(ItemStack i) {
			return String.valueOf(i.getMaxDamage() - i.getDamageValue());
		}

		@Override
		public void paint(GuiGraphicsExtractor g) {
			var font = Minecraft.getInstance().font;
			int w = 0, y = 2;
			for (ItemStack i : this.items) w = Math.max(w, font.width(left(i)));
			g.fill(0, 0, w + 27, this.items.size() * 18 + 2, BG);
			for (ItemStack i : this.items) {
				float part = 1 - (float) i.getDamageValue() / i.getMaxDamage();
				g.item(i, 3, y);
				g.text(font, left(i), 23, y + 4, part < 0.15f ? 0xFFFF6B5E : part < 0.4f ? 0xFFFFC857 : TEXT);
				y += 18;
			}
		}
	}
}
