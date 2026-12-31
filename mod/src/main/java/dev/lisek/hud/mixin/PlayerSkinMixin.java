package dev.lisek.hud.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import dev.lisek.hud.Social;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(AbstractClientPlayer.class)
abstract class PlayerSkinMixin {
	@ModifyReturnValue(method = "getSkin", at = @At("RETURN"))
	private PlayerSkin lisek$cape(PlayerSkin s) {
		var cape = Social.cape(((AbstractClientPlayer) (Object) this).getUUID());
		return cape == null ? s : new PlayerSkin(s.body(), cape, s.elytra(), s.model(), s.secure());
	}
}
