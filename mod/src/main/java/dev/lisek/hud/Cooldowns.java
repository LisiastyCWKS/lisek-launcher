package dev.lisek.hud;

import java.util.HashMap;
import java.util.Map;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemCooldowns;
import net.minecraft.world.item.ItemStack;

/** Pamięta długość cooldownów, bo gra udostępnia tylko procent. Wypełniane przez mixin. */
public final class Cooldowns {
	private static final Map<Identifier, Integer> LENGTH = new HashMap<>();

	public static void started(Identifier group, int ticks) {
		LENGTH.put(group, ticks);
	}

	static float remaining(ItemCooldowns cd, ItemStack s) {
		return cd.getCooldownPercent(s, 0) * LENGTH.getOrDefault(cd.getCooldownGroup(s), 0) / 20f;
	}
}
