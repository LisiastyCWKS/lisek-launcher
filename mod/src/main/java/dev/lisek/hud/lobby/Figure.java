package dev.lisek.hud.lobby;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.lisek.hud.HatLayer;
import java.util.function.Supplier;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.Model;
import net.minecraft.client.model.geom.ModelLayers;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Mth;
import net.minecraft.util.Unit;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;
import org.joml.Quaternionf;
import org.joml.Vector3f;

/** Postać gracza zbudowana z modelu i skina z gry, ale ustawiana przez nas. Kąty jak w launcherze: oś Y w górę, przód +Z. */
final class Figure {
	static final float SCALE = 0.9375f / 16;
	final Vector3f pos = new Vector3f();
	/** Obroty w radianach: głowa, tułów, ręce i nogi. */
	final Vector3f head = new Vector3f(), body = new Vector3f(), armR = new Vector3f(), armL = new Vector3f(), legR = new Vector3f(), legL = new Vector3f();
	final Quaternionf tip = new Quaternionf();
	float yaw, roll, crouch, lift;
	int tint = 0xFFFFFF;
	String hat = "none";
	private final Supplier<PlayerSkin> skin;
	private final Model.Simple[] models = new Model.Simple[2];

	Figure(Supplier<PlayerSkin> skin) {
		this.skin = skin;
	}

	private Model.Simple model(boolean slim) {
		int i = slim ? 1 : 0;
		if (this.models[i] == null) {
			var set = Minecraft.getInstance().getModelManager().entityModels().get();
			this.models[i] = new Model.Simple(set.bakeLayer(slim ? ModelLayers.PLAYER_SLIM : ModelLayers.PLAYER), RenderTypes::entityTranslucent);
		}
		return this.models[i];
	}

	private static void turn(ModelPart p, Vector3f r) {
		p.xRot = r.x;
		p.yRot = -r.y;
		p.zRot = -r.z;
	}

	void submit(SubmitNodeCollector out, Vector3f cam) {
		PlayerSkin s = this.skin.get();
		Model.Simple m = this.model(s.model() == PlayerModelType.SLIM);
		m.resetPose();
		ModelPart root = m.root(), headP = root.getChild("head"), bodyP = root.getChild("body"), rightArm = root.getChild("right_arm"), leftArm = root.getChild("left_arm"), rightLeg = root.getChild("right_leg"), leftLeg = root.getChild("left_leg");
		turn(headP, this.head);
		turn(bodyP, this.body);
		turn(rightArm, this.armR);
		turn(leftArm, this.armL);
		turn(rightLeg, this.legR);
		turn(leftLeg, this.legL);
		// Ręce idą za obrotem tułowia.
		float sin = Mth.sin(-this.body.y), cos = Mth.cos(this.body.y), c = this.crouch;
		rightArm.z = sin * 5;
		rightArm.x = -cos * 5;
		leftArm.z = -sin * 5;
		leftArm.x = cos * 5;
		rightArm.yRot += bodyP.yRot;
		leftArm.yRot += bodyP.yRot;
		bodyP.xRot += c * 0.5f;
		rightArm.xRot += c * 0.4f;
		leftArm.xRot += c * 0.4f;
		for (ModelPart p : new ModelPart[] {bodyP, rightArm, leftArm}) p.y += c * 3.2f;
		headP.y += c * 4.2f;
		rightLeg.z += c * 4;
		leftLeg.z += c * 4;

		PoseStack pose = new PoseStack();
		pose.translate(this.pos.x - cam.x, this.pos.y - cam.y + Lobby.NECK, this.pos.z - cam.z);
		pose.rotate(this.tip);
		pose.rotate(new Quaternionf().rotationY(this.yaw).rotateZ(this.roll));
		pose.translate(0, 24 * SCALE + 0.002f + this.lift - c * 2 * SCALE - Lobby.NECK, 0);
		pose.rotate(new Quaternionf().rotationX((float) Math.PI));
		pose.scale(0.9375f, 0.9375f, 0.9375f);
		int color = 0xFF000000 | this.tint;
		Identifier tex = s.body().texturePath();
		out.submitModel(m, Unit.INSTANCE, pose, m.renderType(tex), Land.FULL_LIGHT, OverlayTexture.NO_OVERLAY, color, null, 0);
		ModelPart hatPart = HatLayer.part(this.hat);
		if (hatPart != null) {
			headP.translateAndRotate(pose);
			out.submitModelPart(hatPart, pose, RenderTypes.entityCutout(HatLayer.texture(this.hat)), Land.FULL_LIGHT, OverlayTexture.NO_OVERLAY, null);
		}
	}

	Vector3f top() {
		return new Vector3f(this.pos.x, this.pos.y + 2.16f - this.crouch * 0.25f, this.pos.z);
	}
}
