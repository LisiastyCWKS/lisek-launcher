package dev.lisek.hud;

import java.util.List;
import java.util.Locale;
import net.minecraft.client.Minecraft;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;

/** Seria trafień i zasięg ostatniego ciosu. Trafienie liczy się dopiero po potwierdzeniu przez serwer. */
public final class Hits {
	private static final long COMBO_TIMEOUT = 3_000, CONFIRM = 1_500;
	private static int combo, target = -1;
	private static long attackAt, hitAt;
	private static double attackReach, reach;

	public static void attack(Entity e) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.player == null) return;
		target = e.getId();
		attackAt = System.currentTimeMillis();
		attackReach = mc.player.getEyePosition().distanceTo(mc.hitResult == null ? e.position() : mc.hitResult.getLocation());
	}

	public static void damaged(LivingEntity e, DamageSource src) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.player == null) return;
		long now = System.currentTimeMillis();
		if (e == mc.player) {
			if (src.getEntity() != null) combo = 0;
		} else if (e.getId() == target && src.getEntity() == mc.player && now - attackAt < CONFIRM) {
			combo = combo() + 1;
			hitAt = now;
			reach = attackReach;
			target = -1;
		}
	}

	public static int combo() {
		return System.currentTimeMillis() - hitAt > COMBO_TIMEOUT ? 0 : combo;
	}

	public static double reach() {
		return reach;
	}

	static List<String> comboLines() {
		return List.of("Combo " + combo());
	}

	static List<String> reachLines() {
		return List.of(reach == 0 ? "Zasięg –" : String.format(Locale.ROOT, "Zasięg %.2f", reach));
	}
}
