package dev.lisek.hud.mixin;

import dev.lisek.hud.Hits;
import net.minecraft.client.Minecraft;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(LivingEntity.class)
abstract class LivingEntityMixin {
	@Inject(method = "handleDamageEvent", at = @At("HEAD"))
	private void lisek$damaged(DamageSource source, CallbackInfo ci) {
		if (Minecraft.getInstance().isSameThread()) Hits.damaged((LivingEntity) (Object) this, source);
	}
}
