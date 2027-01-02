package dev.lisek.hud.lobby;

import com.mojang.blaze3d.platform.InputConstants;
import com.mojang.blaze3d.platform.cursor.CursorTypes;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import dev.lisek.hud.Config;
import dev.lisek.hud.LisekHud;
import dev.lisek.hud.Social;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.client.renderer.texture.TextureAtlas;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.core.Holder;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.util.Mth;
import net.minecraft.util.Util;
import net.minecraft.world.item.component.ResolvableProfile;
import org.joml.Matrix4f;
import org.joml.Vector3f;

/** Żywe tło menu głównego: kraina z bloków, po której chodzi własna postać gracza. */
public final class Lobby {
	public enum Emote { WAVE, CLAP, DANCE, SIT }

	enum Move { UP, DOWN, LEFT, RIGHT, JUMP, SNEAK }

	private static final class Guest {
		final Figure figure;
		final String name;
		final float phase = (float) Math.random() * 6;
		final float[] spot;
		UUID id;

		Guest(Figure figure, String name, float[] spot) {
			this.figure = figure;
			this.name = name;
			this.spot = spot;
		}
	}

	/** Drobinka w powietrzu: położenie, prędkość, pozostały czas i kolor. */
	private static final class Bit {
		float x, y, z, vx, vy, vz, left;
		int color;
	}

	private record Flake(float[] at, float speed, float phase) {}

	static final float NECK = 1.4f;
	private static final float WALK = 4.3f, RUN = 5.6f, SNEAK = 1.3f, GRAVITY = 30, JUMP = 8.7f, HALF = 0.3f, PI = (float) Math.PI;
	private static final Identifier SHADOW = Identifier.withDefaultNamespace("textures/misc/shadow.png");
	private static final float[][] SPOTS = {{1.7f, -1.3f}, {-1, -2.6f}, {-2.6f, -5}};
	private static Lobby instance;
	private static boolean broken;

	private final Minecraft mc = Minecraft.getInstance();
	private Land land;
	private CompletableFuture<Land> building;
	private String key = "", wanted = "";
	private long last, checked;
	private float t, rise;
	/** Kamera: punkt, na który patrzy, obrót, pochylenie, odległość i to, na ile gracz ją przejął. */
	private final Vector3f at = new Vector3f(), eye = new Vector3f(), ahead = new Vector3f(0, 0, -1), right = new Vector3f(1, 0, 0), above = new Vector3f(0, 1, 0);
	private float camYaw, camPitch = 0.1f, zoom = 1, far = 7.6f, roam, driftX, driftY, intro, lensX = 1, lensY = 1, shiftX, shiftY = 0.06f;
	private int w = 1, h = 1;
	private boolean live, placed;
	private float mx, my;
	/** Średni czas wysyłania świata do karty graficznej, w milisekundach. */
	private float cost;
	// Postać.
	private final Figure me;
	private final Vector3f speed = new Vector3f();
	private final Set<Move> held = EnumSet.noneOf(Move.class);
	private Vector3f goal;
	private float goalLeft, still = 9, peak, bodyYaw, lookYaw, lookPitch, squash, daze, duck, crouch, pace, stride, wave, hit = 9, hangA, hangW, hangLift, emoteT;
	private boolean grounded = true, sneaking, running;
	private long tapped;
	private Emote emote;
	private int pokes;
	private long pokedAt;
	// Mysz: chwyt postaci albo obracanie kamery.
	private boolean down, moved, carried;
	private float fromX, fromY, lastX, lastY;
	private final List<Pet> pets = new ArrayList<>();
	private final List<Guest> guests = new ArrayList<>();
	private List<Social.Friend> seen = List.of();
	private final List<Bit> bits = new ArrayList<>();
	private final List<Flake> flakes = new ArrayList<>();

	private Lobby() {
		this.me = new Figure(this.mc.getSkinManager().createLookup(this.mc.getGameProfile(), false));
	}

	public static Lobby get() {
		if (instance == null) instance = new Lobby();
		return instance;
	}

	public static boolean active() {
		return !broken && LisekHud.lobby.cfg.on;
	}

	/** Rysuje scenę zamiast panoramy. Gdy coś pójdzie nie tak, zwraca false i zostaje zwykłe tło gry. */
	public static boolean draw(GuiGraphicsExtractor g, Screen screen) {
		if (!active() || Minecraft.getInstance().level != null) return false;
		try {
			get().frame(g, screen.width, screen.height, screen instanceof TitleScreen && Minecraft.getInstance().gui.screen() == screen);
			return true;
		} catch (RuntimeException e) {
			fail(e);
			return false;
		}
	}

	private static void fail(RuntimeException e) {
		broken = true;
		instance = null;
		LisekHud.LOG.error("Menu z postacią nie działa, wraca zwykłe tło gry", e);
	}

	static float damp(float a, float b, float speed, float dt) {
		return Mth.lerp(1 - (float) Math.exp(-speed * dt), a, b);
	}

	/** Kąt `b` zapisany tak, żeby od `a` było do niego najbliżej. */
	static float near(float a, float b) {
		return a + (float) Math.atan2(Math.sin(b - a), Math.cos(b - a));
	}

	// ---------------------------------------------------------------- świat

	private static String profile() {
		Path p = FabricLoader.getInstance().getGameDir().toAbsolutePath().normalize();
		// Launcher trzyma grę w katalogu instances/<profil>/minecraft i z nazwy profilu losuje krainę.
		if (p.endsWith("minecraft") && p.getParent() != null) p = p.getParent();
		return p.getFileName() == null ? "witaj" : p.getFileName().toString();
	}

	private void build() {
		long now = Util.getMillis();
		if (now - this.checked > 1000 || this.wanted.isEmpty()) {
			this.checked = now;
			Mood mood = Config.get().lobby;
			String seed = mood.seed(profile());
			Mood.Light light = mood.light();
			this.wanted = seed + "|" + light;
			boolean stale = this.land != null && this.land.sprites.stale();
			if (this.building == null && (stale || !this.wanted.equals(this.key))) {
				this.key = this.wanted;
				Land.Sprites sprites = Land.Sprites.load(Land.biomeOf(seed));
				this.building = CompletableFuture.supplyAsync(() -> new Land(seed, light, sprites), Util.backgroundExecutor());
			}
			this.seat();
		}
		if (this.building == null || !this.building.isDone()) return;
		Land next = this.building.join();
		this.building = null;
		boolean fresh = this.land == null || this.land.biome != next.biome;
		this.land = next;
		if (fresh) this.start();
		else this.me.pos.y = Math.max(this.me.pos.y, next.ground(this.me.pos.x, this.me.pos.z));
		this.scatter();
		this.pets.clear();
		this.pets();
	}

	/** Zapomina sprawdzenie, żeby zmiana ustawień zadziałała od razu. */
	public void changed() {
		this.checked = 0;
		this.pets();
	}

	private void pets() {
		if (!Config.get().lobby.foxes) this.pets.clear();
		else if (this.pets.isEmpty() && this.land != null) {
			this.pets.add(new Pet(1, this.land, -1.2f, 0.9f));
			this.pets.add(new Pet(0.72f, this.land, 1.5f, 0.8f));
		}
	}

	/** Znajomi, którzy są teraz w sieci, stoją obok. */
	private void seat() {
		List<Social.Friend> list = Config.get().lobby.friends ? Social.friends.stream().filter(Social.Friend::online).limit(SPOTS.length).toList() : List.of();
		if (list.equals(this.seen)) return;
		this.seen = list;
		this.guests.clear();
		for (int i = 0; i < list.size(); i++) {
			try {
				UUID id = UUID.fromString(list.get(i).uuid());
				this.guests.add(new Guest(new Figure(this.mc.playerSkinRenderCache().createSkinLookup(ResolvableProfile.createUnresolved(id))), list.get(i).name(), SPOTS[i]));
				this.guests.getLast().id = id;
			} catch (IllegalArgumentException e) {
				LisekHud.LOG.debug("Zły identyfikator znajomego", e);
			}
		}
	}

	/** Nowe wejście: kamera najeżdża, teren wyrasta, a postać przybiega albo spada z nieba. */
	private void start() {
		Mood mood = Config.get().lobby;
		this.me.pos.set(0.5f, this.land.ground(0.5, 0.5), 0.5f);
		this.at.set(this.me.pos);
		this.speed.zero();
		this.goal = null;
		this.grounded = true;
		this.camYaw = 0;
		this.camPitch = 0.1f;
		this.zoom = 1;
		this.roam = 0;
		this.still = 9;
		this.carried = this.down = false;
		this.emote = null;
		this.peak = this.me.pos.y;
		this.bodyYaw = this.lookYaw = 0;
		boolean calm = this.calm();
		this.rise = calm ? 9 : 0;
		this.intro = calm ? 0 : 1;
		int how = calm ? 3 : mood.arrive == 0 ? Math.random() < 0.6 ? 1 : 2 : mood.arrive;
		if (how == 3) return;
		if (how == 1) for (int[] s : new int[][] {{8, -4}, {8, -1}, {7, -7}, {3, -9}, {9, 2}, {-3, -10}}) {
			if (!this.clear(s[0], s[1])) continue;
			this.goal = new Vector3f(this.me.pos);
			this.goalLeft = 5.5f;
			this.me.pos.set(s[0], this.land.ground(s[0], s[1]), s[1]);
			this.bodyYaw = (float) Math.atan2(-s[0], -s[1]);
			return;
		}
		this.me.pos.y += 15;
		this.peak = this.me.pos.y;
		this.grounded = false;
	}

	private boolean clear(float x, float z) {
		int before = this.land.ground(x, z);
		for (float q = 0; q <= 1; q += 0.03f) {
			float a = Mth.lerp(q, x, 0.5f), c = Mth.lerp(q, z, 0.5f);
			int g = this.land.ground(a, c);
			if (Math.abs(g - before) > 1 || this.land.solid(a + 0.3, g + 0.5, c) || this.land.solid(a - 0.3, g + 0.5, c) || this.land.solid(a, g + 2.5, c)) return false;
			before = g;
		}
		return true;
	}

	/** Gracz, który zatrzymał panoramę w ustawieniach dostępności, nie chce też ruchów kamery. */
	private boolean calm() {
		return this.mc.options.panoramaSpeed().get() < 0.01;
	}

	private void scatter() {
		this.flakes.clear();
		int n = switch (this.land.biome) {
			case 2 -> 200;
			case 3 -> 90;
			default -> this.land.light == Mood.Light.NIGHT && this.land.biome != 4 ? 28 : 36;
		};
		for (int i = 0; i < n; i++) this.flakes.add(new Flake(new float[] {(float) Math.random() * 18 - 9, (float) Math.random() * 7, (float) Math.random() * 18 - 9}, 0.5f + (float) Math.random(), (float) Math.random() * 9));
	}

	private void puff(float x, float y, float z, int color, int n) {
		for (int i = 0; i < n && this.bits.size() < 120; i++) {
			Bit b = new Bit();
			double a = Math.random() * 6.28, v = 0.6 + Math.random() * 1.8;
			b.x = x;
			b.y = y;
			b.z = z;
			b.vx = (float) (Math.cos(a) * v);
			b.vz = (float) (Math.sin(a) * v);
			b.vy = 0.8f + (float) Math.random() * 1.8f;
			b.left = 0.5f + (float) Math.random() * 0.4f;
			b.color = color;
			this.bits.add(b);
		}
	}

	// ---------------------------------------------------------------- sterowanie

	private static Move moveOf(Minecraft mc, KeyEvent e) {
		var o = mc.options;
		KeyMapping[] keys = {o.keyUp, o.keyDown, o.keyLeft, o.keyRight, o.keyJump, o.keyShift};
		for (int i = 0; i < keys.length; i++) if (keys[i].matches(e)) return Move.values()[i];
		return null;
	}

	/** Zwraca true, gdy klawisz należy do sceny i ekran ma go nie dostać. */
	boolean key(KeyEvent e, boolean pressed, boolean focused) {
		// Strzałki, Enter i Tab zostają dla przycisków menu.
		if (e.key() == InputConstants.KEY_UP || e.key() == InputConstants.KEY_DOWN || e.key() == InputConstants.KEY_LEFT || e.key() == InputConstants.KEY_RIGHT || e.key() == InputConstants.KEY_RETURN || e.key() == InputConstants.KEY_TAB) return false;
		Move m = moveOf(this.mc, e);
		if (m == null || this.land == null) return false;
		if (!pressed) {
			this.held.remove(m);
			return false;
		}
		// Spacja na zaznaczonym przycisku ma go wcisnąć.
		if (focused && m == Move.JUMP) return false;
		if (m == Move.UP && !this.held.contains(m)) {
			long now = Util.getMillis();
			if (now - this.tapped < 300) this.running = true;
			this.tapped = now;
		}
		if (this.held.add(m)) {
			this.emote = null;
			this.goal = null;
		}
		return true;
	}

	void release() {
		this.held.clear();
		this.down = false;
		this.drop();
	}

	private void drop() {
		if (!this.carried) return;
		this.carried = false;
		this.speed.set(Math.clamp(this.speed.x, -9, 9), Math.clamp(this.speed.y, -9, 9), Math.clamp(this.speed.z, -9, 9));
		this.peak = this.me.pos.y;
	}

	private boolean over(float x, float y, Vector3f p, float tall, float wide) {
		float[] a = this.screen(p.x, p.y, p.z), b = this.screen(p.x, p.y + tall, p.z);
		float s = Math.abs(a[1] - b[1]) / tall * wide / 2;
		return a[2] > 0 && x > Math.min(a[0], b[0]) - s && x < Math.max(a[0], b[0]) + s && y > Math.min(a[1], b[1]) && y < Math.max(a[1], b[1]);
	}

	void press(double x, double y) {
		if (this.land == null) return;
		this.down = true;
		this.moved = false;
		this.fromX = this.lastX = (float) x;
		this.fromY = this.lastY = (float) y;
	}

	void lift() {
		if (!this.down) return;
		this.down = false;
		if (this.carried) {
			this.drop();
			return;
		}
		if (this.moved) return;
		for (Pet p : this.pets) if (this.over(this.fromX, this.fromY, p.pos, 0.75f, 0.9f)) {
			p.pet();
			this.puff(p.pos.x, p.pos.y + 0.8f, p.pos.z, 0xFF6F91, 7);
			this.mc.getSoundManager().play(SimpleSoundInstance.forUI(Holder.direct(SoundEvents.FOX_AMBIENT), 1.15f, 0.5f));
			return;
		}
		if (!this.over(this.fromX, this.fromY, this.me.pos, 1.95f, 0.95f)) {
			if (this.hit > 0.22f) this.hit = 0;
			return;
		}
		long now = Util.getMillis();
		this.pokes = now - this.pokedAt < 700 ? this.pokes + 1 : 1;
		this.pokedAt = now;
		if (this.pokes >= 8) {
			this.duck = 1.6f;
			this.pokes = 0;
		} else if (this.pokes == 3) this.wave = 1.7f;
		else if (this.hit > 0.22f) this.hit = 0;
	}

	boolean scroll(double d) {
		this.zoom = Math.clamp(this.zoom * (d > 0 ? 0.9f : 1.1f), 0.55f, 1.7f);
		return true;
	}

	public void emote(Emote e) {
		this.emote = this.emote == Emote.SIT && e == Emote.SIT || e == Emote.WAVE ? null : e;
		this.emoteT = 0;
		this.goal = null;
		if (e == Emote.WAVE) this.wave = 1.7f;
	}

	private void drag() {
		if (!this.down) return;
		if (!this.moved && Math.hypot(this.mx - this.fromX, this.my - this.fromY) > 3) {
			this.moved = true;
			if (this.over(this.fromX, this.fromY, this.me.pos, 1.95f, 0.95f)) {
				this.carried = true;
				this.goal = null;
				this.emote = null;
			}
		}
		if (this.moved && !this.carried) {
			this.camYaw -= (this.mx - this.lastX) / this.h * 3.2f;
			this.camPitch = Math.clamp(this.camPitch + (this.my - this.lastY) / this.h * 2.4f, -0.25f, 1.1f);
			this.still = 0;
		}
		this.lastX = this.mx;
		this.lastY = this.my;
	}

	// ---------------------------------------------------------------- ruch

	private boolean blocked(float x, float y, float z, float tall) {
		for (int i = 0; i < 4; i++) {
			float a = x + (i < 2 ? -HALF : HALF), c = z + (i % 2 == 0 ? -HALF : HALF);
			for (float q = y + 0.001f; ; q = Math.min(q + 0.9f, y + tall)) {
				if (this.land.solid(a, q, c)) return true;
				if (q >= y + tall) break;
			}
		}
		return false;
	}

	private void walk(float dt) {
		Vector3f p = this.me.pos, v = this.speed;
		int f = (this.held.contains(Move.UP) ? 1 : 0) - (this.held.contains(Move.DOWN) ? 1 : 0), s = (this.held.contains(Move.RIGHT) ? 1 : 0) - (this.held.contains(Move.LEFT) ? 1 : 0);
		boolean moving = f != 0 || s != 0;
		this.sneaking = this.held.contains(Move.SNEAK) || this.sneaking && this.blocked(p.x, p.y, p.z, 1.8f);
		if (f <= 0 || this.sneaking) this.running = false;
		float speed = this.sneaking ? SNEAK : this.running ? RUN : WALK, sin = Mth.sin(this.camYaw), cos = Mth.cos(this.camYaw), n = f != 0 && s != 0 ? 1.4142f : 1;
		float wx = 0, wz = 0;
		if (this.goal != null) {
			float gx = this.goal.x - p.x, gz = this.goal.z - p.z, gd = (float) Math.hypot(gx, gz);
			this.goalLeft -= dt;
			if (this.goalLeft < 0 || gd < 0.25f) this.goal = null;
			else {
				wx = gx / gd * RUN;
				wz = gz / gd * RUN;
				if (this.grounded && this.blocked(p.x + gx / gd * 0.5f, p.y, p.z + gz / gd * 0.5f, 0.9f)) {
					v.y = JUMP;
					this.grounded = false;
				}
			}
		} else if (moving) {
			// Przód to kierunek, w który patrzy kamera.
			wx = (-sin * f + cos * s) / n * speed;
			wz = (-cos * f - sin * s) / n * speed;
		}
		float grip = this.grounded ? 14 : 4;
		v.x = damp(v.x, wx, grip, dt);
		v.z = damp(v.z, wz, grip, dt);
		if (this.held.contains(Move.JUMP) && this.grounded) {
			v.y = JUMP;
			this.grounded = false;
		}
		boolean air = !this.grounded;
		this.peak = air ? Math.max(this.peak, p.y) : p.y;
		float tall = this.sneaking ? 1.5f : 1.8f;
		int steps = Math.max(1, (int) Math.ceil(dt / 0.012));
		float d = dt / steps;
		for (int i = 0; i < steps; i++) {
			float nx = p.x + v.x * d, nz = p.z + v.z * d;
			if (this.stop(nx, p.z, tall)) v.x = 0;
			else p.x = nx;
			if (this.stop(p.x, nz, tall)) v.z = 0;
			else p.z = nz;
			v.y = Math.max(-40, v.y - GRAVITY * d);
			float y = p.y + v.y * d;
			if (!this.blocked(p.x, y, p.z, tall)) {
				p.y = y;
				this.grounded = false;
			} else {
				if (v.y < 0) {
					p.y = Mth.floor(y) + 1;
					this.grounded = true;
				}
				v.y = 0;
			}
		}
		if (air && this.grounded && this.peak - p.y > 1.7f) {
			float fall = this.peak - p.y;
			this.squash = 0.28f;
			this.puff(p.x, p.y + 0.1f, p.z, this.land.dust, Math.min(20, 5 + Math.round(fall * 1.5f)));
			if (fall > 3.2f) this.daze = 1.4f;
		}
		this.still = moving || this.held.contains(Move.JUMP) || this.held.contains(Move.SNEAK) ? 0 : this.still + dt;
	}

	private boolean stop(float x, float z, float tall) {
		float y = this.me.pos.y;
		return this.blocked(x, y, z, tall) || this.sneaking && this.grounded && !this.blocked(x, y - 0.2f, z, 0.1f) || Math.hypot(x, z) > this.land.limit;
	}

	/** Kierunek od kamery przez punkt ekranu. */
	private Vector3f ray(float x, float y) {
		float nx = (x / this.w * 2 - 1 - this.shiftX) / this.lensX, ny = (1 - y / this.h * 2 - this.shiftY) / this.lensY;
		return new Vector3f(this.ahead).fma(nx, this.right).fma(ny, this.above).normalize();
	}

	/** Punkt świata na ekranie: x, y i odległość w głąb. */
	private float[] screen(float x, float y, float z) {
		Vector3f d = new Vector3f(x, y, z).sub(this.eye);
		float deep = d.dot(this.ahead), k = Math.max(0.01f, deep);
		return new float[] {(d.dot(this.right) / k * this.lensX + this.shiftX + 1) / 2 * this.w, (1 - d.dot(this.above) / k * this.lensY - this.shiftY) / 2 * this.h, deep};
	}

	/** Postać wisi na kursorze jak na lince i kołysze się, gdy nią machasz. */
	private void carry(float dt) {
		Vector3f p = this.me.pos, toCam = new Vector3f(this.eye).sub(p).mul(1, 0, 1).normalize(), ray = this.ray(this.mx, this.my);
		float along = ray.dot(toCam);
		if (Math.abs(along) < 0.05f) return;
		float q = new Vector3f(p).sub(this.eye).dot(toCam) / along;
		Vector3f hitAt = new Vector3f(this.eye).fma(q, ray);
		float dx = hitAt.x - this.at.x, dz = hitAt.z - this.at.z, d = (float) Math.hypot(dx, dz), k = Math.min(1, 5 / Math.max(d, 0.001f));
		hitAt.set(this.at.x + dx * k, Math.clamp(hitAt.y - NECK, this.at.y - 2, this.at.y + 3), this.at.z + dz * k);
		if (Math.hypot(hitAt.x, hitAt.z) > this.land.limit) {
			hitAt.x = p.x;
			hitAt.z = p.z;
		}
		Vector3f old = new Vector3f(p), before = new Vector3f(this.speed), side = new Vector3f(toCam.z, 0, -toCam.x);
		p.set(damp(p.x, hitAt.x, 16, dt), damp(p.y, hitAt.y, 16, dt), damp(p.z, hitAt.z, 16, dt));
		for (int i = 0; i < 40 && this.blocked(p.x, p.y, p.z, 1.8f); i++) p.y += 0.1f;
		this.speed.set(p).sub(old).div(dt);
		float push = Math.clamp(new Vector3f(this.speed).sub(before).dot(side) / dt, -160, 160);
		for (int i = 0; i < 4; i++) {
			this.hangW += (-GRAVITY * Mth.sin(this.hangA) - push * Mth.cos(this.hangA)) / 0.85f * dt / 4;
			this.hangW *= (float) Math.exp(-0.4 * dt);
			this.hangA += this.hangW * dt / 4;
			if (Math.abs(this.hangA) > 1.25f) {
				this.hangA = Math.signum(this.hangA) * 1.25f;
				this.hangW *= -0.3f;
			}
		}
		this.grounded = false;
		this.peak = p.y;
		this.still = 9;
	}

	private void aim(float dt) {
		boolean free = this.still < 6, calm = this.calm();
		this.roam = damp(this.roam, free ? 1 : 0, free ? 5 : 1.6f, dt);
		if (!free && !this.down) this.camPitch = damp(this.camPitch, 0.1f, 1.6f, dt);
		this.intro = Math.max(0, this.intro - dt / 2.6f);
		Vector3f p = this.me.pos;
		// W biegu na miejsce i w ręku gracza postać porusza się przed nieruchomą kamerą.
		if (!this.carried && this.goal == null && !(this.intro > 0 && !this.grounded)) this.at.set(damp(this.at.x, p.x, 14, dt), damp(this.at.y, p.y, 9, dt), damp(this.at.z, p.z, 14, dt));
		Vector3f look = new Vector3f(this.at.x, this.at.y + Mth.lerp(this.roam, 0.98f, 1.3f), this.at.z);
		float e = this.intro * this.intro * this.intro, rest = calm ? 0 : 1 - this.roam;
		this.driftX = damp(this.driftX, this.live ? this.mx / this.w - 0.5f : 0, 3, dt);
		this.driftY = damp(this.driftY, this.live ? this.my / this.h - 0.5f : 0, 3, dt);
		float yaw = this.camYaw + e * 0.5f + (Mth.sin(this.t * 0.17f) * 0.02f - this.driftX * 0.07f) * rest, pitch = this.camPitch + e * 0.3f + (Mth.sin(this.t * 0.23f + 2) * 0.008f + this.driftY * 0.035f) * rest, c = Mth.cos(pitch);
		Vector3f dir = new Vector3f(Mth.sin(yaw) * c, Mth.sin(pitch), Mth.cos(yaw) * c);
		float want = Mth.lerp(this.roam, 7.6f, 5.4f) * this.zoom + e * 4, reach = want;
		for (float q = 0.5f; q < want; q += 0.15f) if (this.land.solid(look.x + dir.x * q, look.y + dir.y * q, look.z + dir.z * q)) {
			reach = Math.max(0.9f, q - 0.35f);
			break;
		}
		this.far = reach < this.far ? reach : damp(this.far, reach, 5, dt);
		this.eye.set(look).fma(this.far, dir);
		this.ahead.set(dir).negate();
		this.right.set(Mth.cos(yaw), 0, -Mth.sin(yaw));
		this.above.set(this.right).cross(this.ahead);
		float half = (float) Math.tan(Math.toRadians(Mth.lerp(this.roam, 32, 55) / 2));
		this.lensY = 1 / half;
		this.lensX = this.lensY * this.h / this.w;
	}

	/** Gdzie w poziomie stoi postać, jako ułamek szerokości. Przyciski są po lewej. */
	private float place() {
		int c = Title.center(this.w);
		if (Title.choosing()) return this.w < 380 ? 0.27f : 0.36f;
		return c == this.w / 2 ? 0.84f : Math.clamp((c + 110f + this.w - Title.taken()) / 2 / this.w, 0.5f, 0.8f);
	}

	private float[] watch(Vector3f p) {
		float[] s = this.screen(p.x, p.y + 1.6f, p.z);
		float reach = this.h * 0.55f;
		if (!this.live) return new float[] {Mth.sin(this.t * 0.45f) * 0.45f + 0.2f, Mth.sin(this.t * 0.3f) * 0.08f};
		return new float[] {Math.clamp((float) Math.atan((this.mx - s[0]) / reach) * 1.05f, -1.25f, 1.25f), Math.clamp((float) Math.atan((this.my - s[1]) / reach) * 0.85f, -0.7f, 0.75f)};
	}

	private void pose(float dt) {
		Figure b = this.me;
		Vector3f p = b.pos;
		float flat = (float) Math.hypot(this.speed.x, this.speed.z), face = this.bodyYaw, yaw, pitch;
		boolean posing = this.still > 2.5f && this.goal == null;
		if (posing) {
			float[] a = this.watch(p);
			yaw = this.camYaw + a[0];
			pitch = a[1];
			face = this.camYaw + a[0] * 0.38f;
		} else {
			// Podczas spaceru głowa patrzy tam, gdzie kamera, a tułów tam, gdzie idziemy.
			yaw = this.camYaw + PI;
			pitch = Math.clamp(this.camPitch * 0.8f - 0.05f, -0.5f, 0.8f);
			if (flat > 0.3f) {
				face = (float) Math.atan2(this.speed.x, this.speed.z);
				if (Math.abs(near(0, face - yaw)) > 1.7f) yaw = face;
			} else if (Math.abs(near(0, yaw - this.bodyYaw)) > 1.2f && this.hit >= 0.3f) yaw = this.bodyYaw;
		}
		this.bodyYaw = damp(this.bodyYaw, near(this.bodyYaw, face), posing ? 3.5f : 11, dt);
		this.lookYaw = damp(this.lookYaw, near(this.lookYaw, yaw), 10, dt);
		this.lookPitch = damp(this.lookPitch, pitch, 9, dt);
		this.squash = Math.max(0, this.squash - dt);
		this.daze = Math.max(0, this.daze - dt);
		this.duck = Math.max(0, this.duck - dt);
		this.wave = Math.max(0, this.wave - dt);
		this.hit += dt;
		this.emoteT += dt;
		if (this.emote != null && this.emote != Emote.SIT && this.emoteT > (this.emote == Emote.DANCE ? 6 : 2.4f)) this.emote = null;
		this.hangLift = damp(this.hangLift, this.carried ? 1 : 0, this.carried ? 14 : 9, dt);
		if (!this.carried) {
			this.hangA = damp(this.hangA, 0, 9, dt);
			this.hangW = 0;
		}
		boolean ducked = this.sneaking || this.squash > 0 || this.duck > 0 && (int) (this.duck / 0.16f) % 2 == 0;
		this.crouch = damp(this.crouch, ducked ? 1 : 0, 22, dt);
		this.pace = damp(this.pace, this.grounded ? Math.min(flat / WALK, 1.25f) : 0.25f, 12, dt);
		this.stride += flat * dt * 2.35f;
		float c = this.crouch, air = this.grounded ? 0 : 1, swing = Mth.sin(this.stride) * this.pace * (1 - c * 0.45f), breath = Mth.sin(this.t * 1.9f);
		float up = Math.min(1, this.wave * 4) * Math.min(1, (1.7f - this.wave) * 6 + 0.01f), k = Math.min(1, this.hit / 0.3f), punch = Mth.sin(Mth.sqrt(k) * PI), twist = k < 1 ? Mth.sin(Mth.sqrt(k) * 2 * PI) * 0.22f : 0;
		// Wychylenie wokół karku, za który trzyma kursor.
		Vector3f axis = new Vector3f(this.eye).sub(p).mul(1, 0, 1).normalize();
		b.tip.rotationAxis(this.hangA, axis.x, 0, axis.z);
		b.yaw = this.bodyYaw;
		b.roll = b.lift = 0;
		b.crouch = c;
		b.body.set(0, twist, 0);
		b.head.set(this.lookPitch, Math.clamp(near(0, this.lookYaw - this.bodyYaw), -1.3f, 1.3f), 0);
		b.armL.set(swing * 0.85f - air * 0.35f + breath * 0.03f, 0, 0.05f + breath * 0.025f + air * 0.25f);
		b.armR.set((-swing * 0.85f - air * 0.35f) * (1 - up) - breath * 0.03f - punch * 1.75f, 0, -0.05f - breath * 0.025f - air * 0.25f * (1 - up) - up * (2.55f + Mth.sin(this.t * 13) * 0.28f) + punch * 0.35f);
		b.legR.set(swing * 1.05f + air * 0.3f, 0, -0.005f);
		b.legL.set(-swing * 1.05f - air * 0.3f, 0, 0.005f);
		if (this.daze > 0) {
			float d = Math.min(1, this.daze * 2);
			b.head.z = Mth.sin(this.t * 9) * 0.28f * d;
			b.head.x += 0.15f * d;
		}
		if (this.emote != null) this.act(b, this.emote, this.emoteT, Math.min(1, this.emoteT * 5));
		if (this.hangLift > 0.01f) {
			// Macha rękami i nogami, dopóki ktoś trzyma go w powietrzu.
			float l = this.hangLift, t = this.t;
			b.armR.set(Mth.lerp(l, b.armR.x, -0.45f + Mth.sin(t * 14) * 0.5f), 0, Mth.lerp(l, b.armR.z, -1.05f - Mth.sin(t * 10) * 0.3f));
			b.armL.set(Mth.lerp(l, b.armL.x, -0.45f - Mth.sin(t * 14) * 0.5f), 0, Mth.lerp(l, b.armL.z, 1.05f + Mth.sin(t * 10) * 0.3f));
			b.legR.x = Mth.lerp(l, b.legR.x, Mth.sin(t * 17) * 0.55f);
			b.legL.x = Mth.lerp(l, b.legL.x, -Mth.sin(t * 17) * 0.55f);
		}
		b.tint = this.land.glow(p.x, p.y + 1, p.z);
		b.hat = Social.hat(this.mc.getUser().getProfileId());
	}

	private void act(Figure b, Emote kind, float t, float e) {
		switch (kind) {
			case CLAP -> {
				float k = Math.abs(Mth.sin(t * 9)) * 0.32f;
				b.armR.set(Mth.lerp(e, b.armR.x, -1.35f), e * (-0.55f + k), 0);
				b.armL.set(Mth.lerp(e, b.armL.x, -1.35f), e * (0.55f - k), 0);
			}
			case DANCE -> {
				float s = Mth.sin(t * 7);
				b.lift = Math.abs(s) * 0.09f * e;
				b.yaw += s * 0.25f * e;
				b.roll = s * 0.06f * e;
				b.head.z = -s * 0.16f * e;
				b.armR.set(e * (-1.5f - s * 0.8f), 0, e * -0.35f);
				b.armL.set(e * (-1.5f + s * 0.8f), 0, e * 0.35f);
				b.legR.set(s * 0.4f * e, 0, -0.06f);
				b.legL.set(-s * 0.4f * e, 0, 0.06f);
			}
			case SIT -> {
				b.lift = -10 * Figure.SCALE * e;
				b.legR.set(-1.45f * e, 0.22f * e, 0);
				b.legL.set(-1.45f * e, -0.22f * e, 0);
				b.armR.set(Mth.lerp(e, b.armR.x, 0.35f), 0, e * -0.22f);
				b.armL.set(Mth.lerp(e, b.armL.x, 0.35f), 0, e * 0.22f);
			}
			default -> {}
		}
	}

	private void crowd(float dt) {
		boolean moving = Math.hypot(this.speed.x, this.speed.z) > 1 && !this.carried;
		for (Pet p : this.pets) p.update(dt, this.land, this.me.pos, this.camYaw, moving);
		for (Guest g : this.guests) {
			Figure f = g.figure;
			f.pos.set(g.spot[0], this.land.ground(g.spot[0], g.spot[1]), g.spot[1]);
			float[] a = this.watch(f.pos);
			f.yaw = (float) Math.atan2(this.eye.x - f.pos.x, this.eye.z - f.pos.z) + a[0] * 0.25f;
			float b = Mth.sin(this.t * 1.7f + g.phase);
			f.head.set(a[1] * 0.6f, a[0] * 0.4f, 0);
			f.armR.set(-b * 0.03f, 0, -0.06f - b * 0.02f);
			f.armL.set(b * 0.03f, 0, 0.06f + b * 0.02f);
			f.hat = Social.hat(g.id);
			f.tint = this.land.glow(f.pos.x, f.pos.y + 1, f.pos.z);
		}
		for (Bit b : this.bits) {
			b.left -= dt;
			b.vy -= 7 * dt;
			b.x += b.vx * dt;
			b.y += b.vy * dt;
			b.z += b.vz * dt;
		}
		this.bits.removeIf(b -> b.left <= 0);
		boolean up = this.land.biome == 4, snow = this.land.biome == 2, glow = this.firefly();
		for (Flake f : this.flakes) {
			if (glow) f.at[0] += Mth.sin(this.t * 0.6f + f.phase) * dt * 0.25f;
			else {
				f.at[1] += dt * f.speed * (up ? 0.5f : snow ? -0.9f : -0.42f);
				f.at[0] += dt * (0.2f + Mth.sin(this.t + f.phase) * 0.3f) * (this.land.biome == 1 ? 2 : 1);
			}
		}
	}

	private boolean firefly() {
		return this.land.light == Mood.Light.NIGHT && this.land.biome != 4 && this.land.biome != 2 && this.land.biome != 3;
	}

	// ---------------------------------------------------------------- rysowanie

	private void frame(GuiGraphicsExtractor g, int w, int h, boolean live) {
		long now = Util.getNanos();
		float gap = (now - this.last) / 1e9f, dt = Math.clamp(gap, 0.0005f, 0.05f);
		// Po powrocie ze świata postać wchodzi na nowo.
		boolean back = gap > 3 && this.last != 0;
		this.last = now;
		this.w = w;
		this.h = h;
		this.live = live;
		this.mx = (float) this.mc.mouseHandler.getScaledXPos(this.mc.getWindow());
		this.my = (float) this.mc.mouseHandler.getScaledYPos(this.mc.getWindow());
		if (!live) this.release();
		this.build();
		if (this.land == null) {
			g.fill(0, 0, w, h, 0xFF10141C);
			return;
		}
		if (back) this.start();
		this.t += dt;
		this.shiftX = this.placed ? damp(this.shiftX, this.place() * 2 - 1, 7, dt) : this.place() * 2 - 1;
		this.placed = true;
		this.rise += dt;
		this.drag();
		// Postać wchodzi, gdy teren pod nią już stoi.
		if (this.rise > 0.9f) {
			if (this.carried) this.carry(dt);
			else this.walk(dt);
		}
		this.aim(dt);
		this.pose(dt);
		this.crowd(dt);

		this.sky(g);
		g.guiRenderState.addPicturesInPictureState(new LobbyRenderer.State(this, 0, 0, w, h));
		g.nextStratum();
		if (!live) return;
		// Białe napisy na dole giną na śniegu i piasku.
		if (!Title.hidden() && !Title.choosing()) g.fillGradient(0, h - 26, w, h, 0, 0x90000000);
		for (Guest o : this.guests) {
			Vector3f p = o.figure.top();
			this.tag(g, o.name, this.screen(p.x, p.y, p.z));
		}
		if (!this.down && this.over(this.mx, this.my, this.me.pos, 1.95f, 0.95f)) g.requestCursor(CursorTypes.POINTING_HAND);
	}

	private void tag(GuiGraphicsExtractor g, String name, float[] at) {
		if (at[2] < 1.5f) return;
		int tw = this.mc.font.width(name), x = Math.round(at[0]) - tw / 2, y = Math.round(at[1]) - 9;
		g.fill(x - 3, y - 2, x + tw + 3, y + 10, 0x90101318);
		g.text(this.mc.font, name, x, y, 0xFFFFB066);
	}

	int fogColor() {
		return this.land.horizon;
	}

	private void sky(GuiGraphicsExtractor g) {
		// Horyzont wypada tam, gdzie kierunek patrzenia jest poziomy.
		float pitch = (float) Math.asin(Math.clamp(this.ahead.y, -1, 1));
		int line = Math.round((1 - (float) Math.tan(-pitch) * this.lensY - this.shiftY) / 2 * this.h), top = 0xFF000000 | this.land.sky, low = 0xFF000000 | this.land.horizon;
		int from = Math.round(line - this.h * 0.85f);
		if (from > 0) g.fill(0, 0, this.w, from, top);
		g.fillGradient(0, from, this.w, line, top, low);
		if (line < this.h) g.fill(0, Math.max(0, line), this.w, this.h, low);
		if (this.land.light == Mood.Light.NIGHT) for (int i = 0; i < 90; i++) {
			int s = Land.hash("gwiazda" + i);
			int x = Math.floorMod((s >>> 8) % 4000 - Math.round(this.camYaw * 600), 4000) * this.w / 4000, y = line - this.h + Math.floorMod(s, 1000) * (this.h - 30) / 1000;
			int a = 110 + (int) (70 * Mth.sin(this.t * (0.6f + (i % 7) * 0.2f) + i));
			if (y > 0) g.fill(x, y, x + 1, y + 1, a << 24 | 0xFFFFFF);
		}
		if (this.land.biome == 4) return;
		// Słońce albo księżyc z tekstur gry wiszą po przeciwnej stronie niż przyciski.
		Vector3f d = new Vector3f(0.15f, this.land.light == Mood.Light.DUSK ? 0.07f : 0.15f, -1).normalize();
		float[] at = this.screen(this.eye.x + d.x * 50, this.eye.y + d.y * 50, this.eye.z + d.z * 50);
		if (at[2] < 1) return;
		boolean night = this.land.light == Mood.Light.NIGHT;
		int r = Math.round(this.h * (night ? 0.09f : 0.13f) * this.lensY / 3.49f), x = Math.round(at[0]), y = Math.round(at[1]);
		// Tekstury nieba mają czarne tło i w grze są dodawane do nieba, więc bierzemy z nich tylko tarczę.
		float cut = 0.375f;
		g.blit(Identifier.withDefaultNamespace("textures/environment/celestial/" + (night ? "moon/full_moon" : "sun") + ".png"), x - r / 2, y - r / 2, x + r / 2, y + r / 2, cut, 1 - cut, cut, 1 - cut);
	}

	Matrix4f projection() {
		Matrix4f m = new Matrix4f().setPerspective(2 * (float) Math.atan(1 / this.lensY), (float) this.w / this.h, 150, 0.05f, true);
		return new Matrix4f().translation(this.shiftX, this.shiftY, 0).mul(m);
	}

	Matrix4f view() {
		return new Matrix4f().setLookAt(0, 0, 0, this.ahead.x, this.ahead.y, this.ahead.z, 0, 1, 0);
	}

	void submit(SubmitNodeCollector out) {
		PoseStack pose = new PoseStack();
		out.submitCustomGeometry(pose, RenderTypes.entityCutout(TextureAtlas.LOCATION_BLOCKS), (p, v) -> {
			long from = System.nanoTime();
			this.land.draw(v, this.eye, this.ahead, this.rise);
			this.dots(v);
			this.cost += ((System.nanoTime() - from) / 1e6f - this.cost) * 0.05f;
		});
		if (this.rise < 0.9f) return;
		out.submitCustomGeometry(pose, RenderTypes.entityShadow(SHADOW), (p, v) -> {
			this.blob(v, this.me.pos, 0.5f);
			for (Pet o : this.pets) this.blob(v, o.pos, 0.4f);
			for (Guest o : this.guests) this.blob(v, o.figure.pos, 0.5f);
		});
		this.me.submit(out, this.eye);
		for (Guest o : this.guests) o.figure.submit(out, this.eye);
		for (Pet o : this.pets) o.submit(out, this.eye, this.land);
	}

	private void blob(VertexConsumer v, Vector3f p, float r) {
		int y = Mth.floor(p.y + 0.01f);
		while (y > 0 && !this.land.solid(p.x, y - 0.5, p.z)) y--;
		float fade = 1 - (p.y - y) / 6;
		if (fade <= 0) return;
		int color = (int) (fade * 150) << 24 | 0xFFFFFF;
		float[][] c = {{-1, 1}, {1, 1}, {1, -1}, {-1, -1}};
		for (float[] o : c) v.addVertex(p.x + o[0] * r - this.eye.x, y + 0.015f - this.eye.y, p.z + o[1] * r - this.eye.z, color, (o[0] + 1) / 2, (o[1] + 1) / 2, OverlayTexture.NO_OVERLAY, Land.FULL_LIGHT, 0, 1, 0);
	}

	private static float wrap(float x, float n) {
		return Mth.positiveModulo(x + n, 2 * n) - n;
	}

	private void dots(VertexConsumer v) {
		boolean glow = this.firefly(), snow = this.land.biome == 2, ember = this.land.biome == 4;
		int color = switch (this.land.biome) {
			case 1 -> 0xF1DDA8;
			case 2 -> 0xFFFFFF;
			case 3 -> 0xF7B3CF;
			case 4 -> 0xFF9A3D;
			default -> glow ? 0xE9FF8A : this.land.dust;
		};
		float size = glow || ember ? 0.022f : snow ? 0.026f : 0.042f;
		for (Flake f : this.flakes) {
			float x = this.at.x + wrap(f.at[0] - this.at.x, 9), z = this.at.z + wrap(f.at[2] - this.at.z, 9);
			float y = glow ? this.at.y + 0.5f + f.speed * 0.8f + Mth.sin(this.t * 0.8f + f.phase * 3) * 0.3f : this.at.y + 2.5f + wrap(f.at[1] - this.at.y, 3.5f);
			float s = glow ? size * Math.max(0, Mth.sin(this.t * 1.4f + f.phase * 5)) : size;
			if (s <= 0 || this.eye.distanceSquared(x, y, z) < 7) continue;
			this.dot(v, x, y, z, s, glow || snow ? 0 : this.t * f.speed * 1.6f + f.phase, glow || ember ? 0xFF000000 | color : Land.shade(color, this.land.glow(x, y, z), 1));
		}
		for (Bit b : this.bits) this.dot(v, b.x, b.y, b.z, 0.05f * Math.min(1, b.left * 3), b.left * 5, Land.shade(b.color, this.land.glow(b.x, b.y, b.z), 1));
	}

	private void dot(VertexConsumer v, float x, float y, float z, float s, float turn, int color) {
		TextureAtlasSprite t = this.land.plain();
		float cos = Mth.cos(turn) * s, sin = Mth.sin(turn) * s;
		float[][] c = {{-1, -1}, {1, -1}, {1, 1}, {-1, 1}};
		for (float[] o : c) {
			float a = o[0] * cos - o[1] * sin, b = o[0] * sin + o[1] * cos;
			v.addVertex(x + this.right.x * a + this.above.x * b - this.eye.x, y + this.right.y * a + this.above.y * b - this.eye.y, z + this.right.z * a + this.above.z * b - this.eye.z,
				color, t.getU(0.5f), t.getV(0.5f), OverlayTexture.NO_OVERLAY, Land.FULL_LIGHT, 0, 1, 0);
		}
	}

	// ---------------------------------------------------------------- dla testu

	public record Probe(boolean ready, float x, float y, float z, boolean grounded, boolean carried, boolean sneaking, Emote emote, float screenX, float screenY, float petX, float petY, boolean petted, float cost, int biome, int foxes, int guests, int quads) {}

	public Probe probe() {
		Vector3f p = this.me.pos;
		float[] s = this.land == null ? new float[3] : this.screen(p.x, p.y + 1.1f, p.z);
		float[] f = this.pets.isEmpty() ? new float[3] : this.screen(this.pets.getFirst().pos.x, this.pets.getFirst().pos.y + 0.4f, this.pets.getFirst().pos.z);
		return new Probe(this.land != null && this.building == null && this.rise > 2.5f && this.goal == null, p.x, p.y, p.z, this.grounded, this.carried, this.sneaking, this.emote, s[0], s[1], f[0], f[1], !this.pets.isEmpty() && this.pets.getFirst().jumping(), this.cost, this.land == null ? -1 : this.land.biome, this.pets.size(), this.guests.size(), this.land == null ? 0 : this.land.size());
	}
}
