package dev.lisek.hud;

import com.mojang.blaze3d.vertex.PoseStack;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.model.geom.PartPose;
import net.minecraft.client.model.geom.builders.CubeListBuilder;
import net.minecraft.client.model.geom.builders.LayerDefinition;
import net.minecraft.client.model.geom.builders.MeshDefinition;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;

/** Dodatki na głowę: uszy lisa, korona i aureola. */
public final class HatLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
	private static final Map<String, ModelPart> MODELS = new HashMap<>();

	static {
		CubeListBuilder c = CubeListBuilder.create();
		MODELS.put("fox_ears", bake(c.texOffs(0, 0).addBox(-4.5f, -11, -1, 3, 3, 1).texOffs(0, 0).addBox(1.5f, -11, -1, 3, 3, 1)));
		c = CubeListBuilder.create().texOffs(0, 0).addBox(-4.5f, -10, -4.5f, 9, 2, 1).texOffs(0, 0).addBox(-4.5f, -10, 3.5f, 9, 2, 1)
			.texOffs(0, 4).addBox(-4.5f, -10, -3.5f, 1, 2, 7).texOffs(0, 4).addBox(3.5f, -10, -3.5f, 1, 2, 7);
		for (int[] p : new int[][] {{-4, -4}, {0, -4}, {4, -4}, {-4, 4}, {0, 4}, {4, 4}}) c.texOffs(0, 0).addBox(p[0] - 0.5f, -11.5f, p[1] - 0.5f, 1, 1.5f, 1);
		MODELS.put("crown", bake(c));
		MODELS.put("halo", bake(CubeListBuilder.create().texOffs(0, 0).addBox(-4, -13, -4, 8, 1, 1).texOffs(0, 0).addBox(-4, -13, 3, 8, 1, 1)
			.texOffs(0, 4).addBox(-4, -13, -3, 1, 1, 6).texOffs(0, 4).addBox(3, -13, -3, 1, 1, 6)));
	}

	public HatLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent) {
		super(parent);
	}

	/** Model dodatku albo null, gdy gracz go nie nosi. */
	public static ModelPart part(String hat) {
		return MODELS.get(hat);
	}

	public static Identifier texture(String hat) {
		return LisekHud.id("textures/hat/" + hat + ".png");
	}

	private static ModelPart bake(CubeListBuilder cubes) {
		MeshDefinition mesh = new MeshDefinition();
		mesh.getRoot().addOrReplaceChild("hat", cubes, PartPose.ZERO);
		return LayerDefinition.create(mesh, 32, 16).bakeRoot();
	}

	@Override
	public void submit(PoseStack pose, SubmitNodeCollector out, int light, AvatarRenderState state, float yRot, float xRot) {
		var level = Minecraft.getInstance().level;
		if (level == null || state.isInvisible || !state.showHat) return;
		var entity = level.getEntity(state.id);
		if (entity == null) return;
		String hat = Social.hat(entity.getUUID());
		ModelPart model = part(hat);
		if (model == null) return;
		pose.pushPose();
		this.getParentModel().head.translateAndRotate(pose);
		out.submitModelPart(model, pose, RenderTypes.entityCutout(texture(hat)), light, OverlayTexture.NO_OVERLAY, null);
		pose.popPose();
	}
}
