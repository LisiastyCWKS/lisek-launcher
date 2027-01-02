package dev.lisek.hud.lobby;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.animal.fox.AdultFoxModel;
import net.minecraft.client.model.geom.ModelLayers;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.state.FoxRenderState;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Mth;
import org.joml.Quaternionf;
import org.joml.Vector3f;

/** Lis z gry, który chodzi za graczem, siada i cieszy się z głaskania. */
final class Pet {
	final Vector3f pos = new Vector3f();
	private final AdultFoxModel model = new AdultFoxModel(Minecraft.getInstance().getModelManager().entityModels().get().bakeLayer(ModelLayers.FOX));
	private final FoxRenderState state = new FoxRenderState();
	private final float size;
	private Vector3f goal;
	private float yaw = (float) Math.random() * 6, wait = 1 + (float) Math.random() * 2, stride, speed, lift, up;
	private boolean sitting = true;

	Pet(float size, Land land, float x, float z) {
		this.size = size;
		this.place(land, x, z);
	}

	private void place(Land land, float x, float z) {
		this.pos.set(x, land.ground(x, z), z);
	}

	/** Głaskanie: podskok, a potem siad przodem do gracza. */
	void pet() {
		this.up = 4.2f;
		this.goal = null;
		this.sitting = true;
		this.wait = 3;
	}

	boolean jumping() {
		return this.lift > 0;
	}

	private static boolean free(Land land, float x, float z, float y) {
		int g = land.ground(x, z);
		return Math.abs(g - y) <= 1 && !land.solid(x, g + 0.3, z) && Math.hypot(x, z) < land.limit + 2;
	}

	void update(float dt, Land land, Vector3f lead, float yaw, boolean moving) {
		float far = (float) Math.hypot(lead.x - this.pos.x, lead.z - this.pos.z);
		boolean stray = far > 5.5f;
		if (far > 15) this.place(land, lead.x - Mth.sin(yaw) * 3, lead.z - Mth.cos(yaw) * 3);
		this.wait -= dt;
		if (this.wait <= 0 || stray && this.sitting) {
			this.goal = null;
			this.sitting = !stray && !moving && Math.random() < 0.45;
			this.wait = this.sitting ? 2 + (float) Math.random() * 4 : 2.5f;
			for (int i = 0; i < 12 && !this.sitting && this.goal == null; i++) {
				// Przed postacią trzyma się blisko, żeby nie wejść w kamerę.
				boolean back = Math.random() < 0.5;
				double a = yaw + (Math.random() - 0.5) * 2.6 + (back ? Math.PI : 0), d = 1.2 + Math.random() * (back ? 2.3 : 0.7);
				float x = lead.x + (float) (Math.sin(a) * d), z = lead.z + (float) (Math.cos(a) * d);
				if (!land.solid(x, land.ground(x, z) + 0.3, z)) this.goal = new Vector3f(x, 0, z);
			}
		}
		float v = 0;
		if (this.goal != null) {
			float dx = this.goal.x - this.pos.x, dz = this.goal.z - this.pos.z, d = (float) Math.hypot(dx, dz);
			if (d < 0.15f) {
				this.goal = null;
				this.wait = Math.min(this.wait, 0.4f + (float) Math.random());
			} else {
				v = stray || moving ? 4.9f : 1.7f;
				float x = this.pos.x + dx / d * v * dt, z = this.pos.z + dz / d * v * dt;
				if (free(land, x + dx / d * 0.35f, z + dz / d * 0.35f, land.ground(this.pos.x, this.pos.z))) {
					this.pos.x = x;
					this.pos.z = z;
				} else {
					this.goal = null;
					this.wait = 0.1f;
					v = 0;
				}
				this.yaw = Lobby.damp(this.yaw, Lobby.near(this.yaw, (float) Math.atan2(dx, dz)), 9, dt);
			}
		} else if (this.sitting) this.yaw = Lobby.damp(this.yaw, Lobby.near(this.yaw, yaw), 2.5f, dt);
		int g = land.ground(this.pos.x, this.pos.z);
		if (g > this.pos.y + 0.3f && this.lift == 0) this.up = 5.4f;
		this.pos.y = Lobby.damp(this.pos.y, g, 13, dt);
		if (this.up != 0 || this.lift > 0) {
			this.lift += this.up * dt;
			this.up -= 26 * dt;
			if (this.lift <= 0) this.lift = this.up = 0;
		}
		this.speed = Lobby.damp(this.speed, Math.min(1, v / 3), 10, dt);
		this.stride += v * dt * 2.6f;
		this.state.ageInTicks += dt * 20;
		this.state.walkAnimationPos = this.stride;
		this.state.walkAnimationSpeed = this.speed;
		this.state.isSitting = this.sitting && this.speed < 0.15f;
		float look = (float) Math.atan2(lead.x - this.pos.x, lead.z - this.pos.z) - this.yaw;
		this.state.yRot = Lobby.damp(this.state.yRot, this.sitting ? -Math.clamp(Lobby.near(0, look) * 57.3f, -40, 40) : 0, 5, dt);
		this.state.xRot = -6;
	}

	void submit(SubmitNodeCollector out, Vector3f cam, Land land) {
		PoseStack pose = new PoseStack();
		pose.translate(this.pos.x - cam.x, this.pos.y - cam.y + this.lift, this.pos.z - cam.z);
		pose.rotate(new Quaternionf().rotationY(this.yaw));
		pose.scale(this.size, this.size, this.size);
		pose.translate(0, 1.501f, 0);
		pose.rotate(new Quaternionf().rotationX((float) Math.PI));
		Identifier tex = Identifier.withDefaultNamespace(land.biome == 2 ? "textures/entity/fox/fox_snow.png" : "textures/entity/fox/fox.png");
		out.submitModel(this.model, this.state, pose, RenderTypes.entityCutout(tex), Land.FULL_LIGHT, OverlayTexture.NO_OVERLAY, 0xFF000000 | land.glow(this.pos.x, this.pos.y + 0.4, this.pos.z), null, 0);
	}
}
