package dev.lisek.hud.mixin;

import dev.lisek.hud.lobby.Title;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyArg;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Logo, napis i ikony powiadomień idą za przyciskami na lewą stronę, a po ukryciu menu zostaje sama scena. */
@Mixin(TitleScreen.class)
abstract class TitleScreenMixin extends Screen {
	private TitleScreenMixin(Component title) {
		super(title);
	}

	@Inject(method = "extractRenderState", at = @At("HEAD"), cancellable = true)
	private void lisek$bare(GuiGraphicsExtractor graphics, CallbackInfo ci) {
		if (!Title.hidden() && !Title.choosing()) return;
		this.extractPanorama(graphics);
		if (!Title.hidden()) super.extractRenderState(graphics);
		ci.cancel();
	}

	@ModifyArg(method = "extractRenderState", index = 1, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/components/LogoRenderer;extractRenderState(Lnet/minecraft/client/gui/GuiGraphicsExtractor;IF)V"))
	private int lisek$logo(int width) {
		return Title.width(width);
	}

	@ModifyArg(method = "extractRenderState", index = 1, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/components/SplashRenderer;extractRenderState(Lnet/minecraft/client/gui/GuiGraphicsExtractor;ILnet/minecraft/client/gui/Font;F)V"))
	private int lisek$splash(int width) {
		return Title.width(width);
	}

	@ModifyArg(method = "init", index = 0, at = @At(value = "INVOKE", target = "Lcom/mojang/realmsclient/gui/screens/RealmsNotificationsScreen;init(II)V"))
	private int lisek$realms(int width) {
		return Title.width(width);
	}
}
