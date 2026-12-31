package dev.lisek.hud.mixin;

import dev.lisek.hud.Cooldowns;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemCooldowns;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ItemCooldowns.class)
abstract class ItemCooldownsMixin {
	@Inject(method = "addCooldown(Lnet/minecraft/resources/Identifier;I)V", at = @At("HEAD"))
	private void lisek$started(Identifier group, int ticks, CallbackInfo ci) {
		// Zintegrowany serwer liczy to samo w swoim wątku; interesuje nas tylko klient.
		if (net.minecraft.client.Minecraft.getInstance().isSameThread()) Cooldowns.started(group, ticks);
	}
}
