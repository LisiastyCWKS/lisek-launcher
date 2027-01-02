package dev.lisek.hud.lobby;

import com.mojang.blaze3d.ProjectionType;
import com.mojang.blaze3d.buffers.Std140Builder;
import com.mojang.blaze3d.platform.Lighting;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.renderpearl.api.buffers.GpuBuffer;
import com.mojang.renderpearl.api.buffers.GpuBufferSlice;
import net.minecraft.client.gui.navigation.ScreenRectangle;
import net.minecraft.client.gui.render.pip.PictureInPictureRenderer;
import net.minecraft.client.renderer.ProjectionMatrixBuffer;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.feature.FeatureRenderDispatcher;
import net.minecraft.client.renderer.fog.FogRenderer;
import net.minecraft.client.renderer.state.gui.GuiRenderState;
import net.minecraft.client.renderer.state.gui.pip.PictureInPictureRenderState;
import org.joml.Vector3f;
import org.joml.Vector4f;
import org.lwjgl.system.MemoryStack;

/** Rysuje scenę 3D do obrazka, który gra wkleja pod przyciski menu. */
public final class LobbyRenderer extends PictureInPictureRenderer<LobbyRenderer.State> {
	public record State(Lobby lobby, int x0, int y0, int x1, int y1) implements PictureInPictureRenderState {
		@Override
		public float scale() {
			return 1;
		}

		@Override
		public ScreenRectangle scissorArea() {
			return null;
		}

		@Override
		public ScreenRectangle bounds() {
			return PictureInPictureRenderState.getBounds(this.x0, this.y0, this.x1, this.y1, null);
		}
	}

	private final ProjectionMatrixBuffer lens = new ProjectionMatrixBuffer("lisek menu");
	private final GpuBuffer fog = RenderSystem.getDevice().createBuffer(() -> "Lisek menu fog", 136, FogRenderer.FOG_UBO_SIZE);

	/** Dwa światła od strony kamery, żeby twarz postaci nie ginęła w cieniu. */
	private final GpuBuffer lights = RenderSystem.getDevice().createBuffer(() -> "Lisek menu lights", 136, Lighting.UBO_SIZE);

	public LobbyRenderer() {
		try (MemoryStack stack = MemoryStack.stackPush()) {
			var data = Std140Builder.onStack(stack, Lighting.UBO_SIZE).putVec3(new Vector3f(0.35f, 0.75f, 0.55f).normalize()).putVec3(new Vector3f(-0.45f, 0.8f, 0.4f).normalize()).get();
			RenderSystem.getDevice().createCommandEncoder().writeToBuffer(this.lights.slice(), data);
		}
	}

	@Override
	public Class<State> getRenderStateClass() {
		return State.class;
	}

	@Override
	public void prepare(State state, GuiRenderState gui, FeatureRenderDispatcher features, int guiScale) {
		GpuBufferSlice before = RenderSystem.getShaderFog();
		int c = state.lobby.fogColor();
		try (MemoryStack stack = MemoryStack.stackPush()) {
			var data = Std140Builder.onStack(stack, FogRenderer.FOG_UBO_SIZE).putVec4(new Vector4f((c >> 16 & 255) / 255f, (c >> 8 & 255) / 255f, (c & 255) / 255f, 1))
				.putFloat(18).putFloat(39).putFloat(1e6f).putFloat(1e7f).putFloat(1e7f).putFloat(1e7f).get();
			RenderSystem.getDevice().createCommandEncoder().writeToBuffer(this.fog.slice(), data);
		}
		RenderSystem.setShaderFog(this.fog.slice());
		try {
			super.prepare(state, gui, features, guiScale);
		} finally {
			RenderSystem.setShaderFog(before);
		}
	}

	@Override
	protected void renderToTexture(State state, PoseStack unused, SubmitNodeCollector out) {
		RenderSystem.setShaderLights(this.lights.slice());
		RenderSystem.setProjectionMatrix(this.lens.getBuffer(state.lobby.projection()), ProjectionType.PERSPECTIVE);
		RenderSystem.getModelViewStack().set(state.lobby.view());
		state.lobby.submit(out);
	}

	@Override
	protected String getTextureLabel() {
		return "lisek menu";
	}

	@Override
	public void close() {
		super.close();
		this.lens.close();
		this.fog.close();
		this.lights.close();
	}
}
