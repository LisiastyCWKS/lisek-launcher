package dev.lisek.hud.mixin;

import dev.lisek.hud.lobby.Lobby;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Poza światem zamiast panoramy rysujemy scenę z postacią. */
@Mixin(Screen.class)
abstract class ScreenMixin {
	@Inject(method = "extractPanorama", at = @At("HEAD"), cancellable = true)
	private void lisek$lobby(GuiGraphicsExtractor graphics, CallbackInfo ci) {
		if (Lobby.draw(graphics, (Screen) (Object) this)) ci.cancel();
	}
}
