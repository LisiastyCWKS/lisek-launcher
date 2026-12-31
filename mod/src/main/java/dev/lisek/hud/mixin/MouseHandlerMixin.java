package dev.lisek.hud.mixin;

import dev.lisek.hud.Cps;
import dev.lisek.hud.LisekHud;
import net.minecraft.client.Minecraft;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import com.mojang.blaze3d.platform.InputConstants;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyArg;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MouseHandler.class)
abstract class MouseHandlerMixin {
	@Inject(method = "onButton", at = @At("HEAD"))
	private void lisek$cps(long handle, MouseButtonInfo info, int action, CallbackInfo ci) {
		if (action != 1 || Minecraft.getInstance().gui.screen() != null) return;
		if (info.button() == InputConstants.MOUSE_BUTTON_LEFT) Cps.click(true);
		else if (info.button() == InputConstants.MOUSE_BUTTON_RIGHT) Cps.click(false);
	}

	@Inject(method = "onScroll", at = @At("HEAD"), cancellable = true)
	private void lisek$zoomScroll(long handle, double x, double y, CallbackInfo ci) {
		if (y != 0 && LisekHud.zooming()) {
			LisekHud.scrollZoom(y);
			ci.cancel();
		}
	}

	@ModifyArg(method = "turnPlayer", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/player/LocalPlayer;turn(DD)V"), index = 0)
	private double lisek$slowX(double d) {
		return d / LisekHud.currentZoom();
	}

	@ModifyArg(method = "turnPlayer", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/player/LocalPlayer;turn(DD)V"), index = 1)
	private double lisek$slowY(double d) {
		return d / LisekHud.currentZoom();
	}
}
