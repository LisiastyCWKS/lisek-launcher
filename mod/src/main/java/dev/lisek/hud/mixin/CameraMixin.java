package dev.lisek.hud.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import dev.lisek.hud.LisekHud;
import net.minecraft.client.Camera;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(Camera.class)
abstract class CameraMixin {
	@ModifyReturnValue(method = "calculateFov", at = @At("RETURN"))
	private float lisek$zoom(float fov) {
		return fov / LisekHud.zoomFactor();
	}
}
