package dev.lisek.hud.lobby;

import com.mojang.blaze3d.vertex.VertexConsumer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.client.renderer.texture.TextureAtlas;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import net.minecraft.client.resources.model.sprite.SpriteId;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Mth;
import org.joml.Vector3f;

/** Świat z bloków za menu. Te same wzory co w launcherze (terrain.ts), więc profil ma tu tę samą krainę i te same pagórki. */
final class Land {
	static final int FULL_LIGHT = 0xF000F0;
	private static final int R = 44, S = 2 * R, H = 52, BASE = 12;
	private static final byte TOP = 1, UNDER = 2, DEEP = 3, LOG = 4, LEAF = 5, GLOW = 6, CACTUS = 7, PLANT = 8;

	/** Kafelek: nazwa tekstury z atlasu bloków, kolor biomu i opcjonalnie barwiona nakładka. */
	private record Tile(String name, int tint, String overlay) {
		Tile(String name) {
			this(name, 0xFFFFFF, null);
		}

		Tile(String name, int tint) {
			this(name, tint, null);
		}
	}

	private record Kind(Tile top, Tile side, Tile under, Tile deep, Tile log, Tile ring, Tile leaf, List<Tile> plants, float density, int trees, int day, int night, int dust) {}

	private static List<Tile> plants(int grass, int count, Tile... rest) {
		List<Tile> out = new ArrayList<>();
		for (int i = 0; i < count; i++) out.add(new Tile("short_grass", grass));
		out.addAll(List.of(rest));
		return out;
	}

	private static Kind grassy(int grass, String wood, Tile leaf, List<Tile> plants, float density, int trees, int day, int night, int dust) {
		return new Kind(new Tile("grass_block_top", grass), new Tile("grass_block_side", grass, "grass_block_side_overlay"), new Tile("dirt"), new Tile("stone"),
			new Tile(wood + "_log"), new Tile(wood + "_log_top"), leaf, plants, density, trees, day, night, dust);
	}

	static final String[] NAMES = {"Łąka", "Pustynia", "Śnieg", "Wiśniowy gaj", "Nether", "Dżungla"};
	private static final Tile SAND = new Tile("sand");
	private static final Kind[] KINDS = {
		grassy(0x91BD59, "oak", new Tile("oak_leaves", 0x77AB2F), plants(0x91BD59, 7, new Tile("poppy"), new Tile("dandelion"), new Tile("cornflower"), new Tile("oxeye_daisy")), 0.16f, 34, 0x9FD0EE, 0x1C2B4A, 0x69A83F),
		new Kind(SAND, SAND, SAND, new Tile("sandstone"), new Tile("cactus_side"), new Tile("cactus_top"), new Tile("cactus_side"), List.of(new Tile("dead_bush")), 0.02f, 30, 0xF3CF9B, 0x3A2A48, 0xE6CF8F),
		new Kind(new Tile("snow"), new Tile("grass_block_snow"), new Tile("dirt"), new Tile("stone"), new Tile("spruce_log"), new Tile("spruce_log_top"), new Tile("spruce_leaves", 0x619961), List.of(new Tile("fern", 0x80B497)), 0.03f, 38, 0xC9DCEA, 0x1E2C48, 0xEEF4F8),
		grassy(0xB6DB61, "cherry", new Tile("cherry_leaves"), plants(0xB6DB61, 5, new Tile("pink_tulip"), new Tile("azure_bluet")), 0.16f, 24, 0xF2B9CF, 0x352A4E, 0x79B356),
		new Kind(new Tile("crimson_nylium"), new Tile("crimson_nylium_side"), new Tile("netherrack"), new Tile("netherrack"), new Tile("crimson_stem"), new Tile("crimson_stem_top"), new Tile("nether_wart_block"), List.of(new Tile("crimson_roots"), new Tile("crimson_roots"), new Tile("crimson_fungus")), 0.16f, 30, 0xE39A6A, 0x331D2B, 0xC4533F),
		grassy(0x59C93C, "jungle", new Tile("jungle_leaves", 0x30BB0B), plants(0x59C93C, 3, new Tile("fern", 0x59C93C), new Tile("fern", 0x59C93C)), 0.24f, 46, 0xA6D9C6, 0x16323B, 0x4F9440),
	};

	/** Ściany bloku: normalna, cztery rogi przeciwnie do ruchu wskazówek zegara i jasność. */
	private static final int[][] FACES = {
		{1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1}, {-1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0},
		{0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0}, {0, -1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1},
		{0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1}, {0, 0, -1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0},
	};
	private static final float[] SIDE = {0.68f, 0.78f, 1, 0.5f, 0.88f, 0.6f}, AO = {0.5f, 0.68f, 0.85f, 1};
	/** Skąd świeci słońce. */
	private static final Vector3f SUN = new Vector3f(-14, 22, 17).normalize();

	static int hash(String s) {
		int h = 0x811C9DC5;
		for (int c : s.codePoints().toArray()) h = (h ^ c) * 16777619;
		return h;
	}

	static int biomeOf(String seed) {
		return Integer.remainderUnsigned(hash(seed), KINDS.length);
	}

	private static final class Rng {
		private int seed;

		Rng(int seed) {
			this.seed = seed;
		}

		double next() {
			this.seed += 0x6D2B79F5;
			int t = (this.seed ^ this.seed >>> 15) * (1 | this.seed);
			t = t + (t ^ t >>> 7) * (61 | t) ^ t;
			return Integer.toUnsignedLong(t ^ t >>> 14) / 4294967296.0;
		}
	}

	private record Noise(int seed, int k) {
		private double at(int x, int z) {
			int n = x * 374761393 ^ z * 668265263 ^ this.seed;
			n = (n ^ n >>> 13) * 1274126177;
			return Integer.toUnsignedLong(n ^ n >>> 16) / 4294967296.0;
		}

		double get(int x, int z) {
			double a = (double) x / this.k, b = (double) z / this.k;
			int i = Mth.floor(a), j = Mth.floor(b);
			double u = a - i, v = b - j;
			u = u * u * (3 - 2 * u);
			v = v * v * (3 - 2 * v);
			return (this.at(i, j) * (1 - u) + this.at(i + 1, j) * u) * (1 - v) + (this.at(i, j + 1) * (1 - u) + this.at(i + 1, j + 1) * u) * v;
		}
	}

	/** Obrazki z atlasu. Pobieramy je w wątku gry, zanim ruszy budowa w tle. */
	record Sprites(Map<String, TextureAtlasSprite> map, TextureAtlasSprite grass) {
		static TextureAtlasSprite find(String name) {
			return Minecraft.getInstance().getAtlasManager().get(new SpriteId(TextureAtlas.LOCATION_BLOCKS, Identifier.withDefaultNamespace("block/" + name)));
		}

		static Sprites load(int biome) {
			Map<String, TextureAtlasSprite> map = new HashMap<>();
			Kind k = KINDS[biome];
			List<Tile> all = new ArrayList<>(List.of(k.top, k.side, k.under, k.deep, k.log, k.ring, k.leaf, new Tile("shroomlight"), new Tile("lantern"), new Tile("white_concrete")));
			all.addAll(k.plants);
			for (Tile t : all) {
				map.computeIfAbsent(t.name, Sprites::find);
				if (t.overlay != null) map.computeIfAbsent(t.overlay, Sprites::find);
			}
			return new Sprites(map, map.get("white_concrete"));
		}

		/** Po zmianie paczki zasobów atlas powstaje od nowa i stare współrzędne przestają pasować. */
		boolean stale() {
			return find("white_concrete") != this.grass;
		}
	}

	final int biome, sky, horizon, dust;
	final Mood.Light light;
	final Sprites sprites;
	final float limit = 14;
	private final byte[] cells = new byte[S * S * H];
	private final short[] tall = new short[S * S];
	private final int lamp;
	/** Wierzchołki po cztery na ścianę: x, y, z, u, v. */
	private float[] data = new float[1 << 18];
	private int[] tone = new int[1 << 15];
	private byte[] facing = new byte[1 << 13];
	private int quads;

	Land(String seed, Mood.Light light, Sprites sprites) {
		this.light = light;
		this.sprites = sprites;
		int h0 = hash(seed);
		Rng r = new Rng(h0);
		this.biome = Integer.remainderUnsigned(h0, KINDS.length);
		Kind k = KINDS[this.biome];
		this.dust = k.dust;
		int base = light == Mood.Light.NIGHT ? k.night : k.day;
		this.horizon = switch (light) {
			case NIGHT -> base;
			case DUSK -> 0xFFA468;
			case DAY -> mix(base, 0xFFFFFF, 0.5f);
		};
		this.sky = switch (light) {
			case NIGHT -> mix(base, 0x050914, 0.6f);
			case DUSK -> mix(base, 0x3D4486, 0.75f);
			case DAY -> this.biome == 0 || this.biome == 5 ? mix(base, 0x6CA6F5, 0.6f) : base;
		};
		this.shape(k, r);
		this.lamp = this.ground(-2, 0);
		this.mesh(k, r);
		this.lantern();
	}

	static int mix(int a, int b, float t) {
		int out = 0;
		for (int s = 16; s >= 0; s -= 8) out |= Math.round(Mth.lerp(t, a >> s & 255, b >> s & 255)) << s;
		return out;
	}

	private static int ix(int x, int y, int z) {
		return ((z + R) * S + x + R) * H + y;
	}

	private byte get(int x, int y, int z) {
		return x >= -R && x < R && z >= -R && z < R && y >= 0 && y < H ? this.cells[ix(x, y, z)] : y >= H ? 0 : DEEP;
	}

	private void put(int x, int y, int z, byte b, boolean over) {
		if (x < -R || x >= R || z < -R || z >= R || y < 0 || y >= H) return;
		int i = ix(x, y, z);
		if (over || this.cells[i] == 0 || this.cells[i] >= PLANT) this.cells[i] = b;
	}

	int ground(double x, double z) {
		return this.tall[(Math.clamp(Mth.floor(z), -R, R - 1) + R) * S + Math.clamp(Mth.floor(x), -R, R - 1) + R];
	}

	boolean solid(double x, double y, double z) {
		byte b = this.get(Mth.floor(x), Mth.floor(y), Mth.floor(z));
		return b > 0 && b < PLANT;
	}

	private void shape(Kind k, Rng r) {
		Noise big = new Noise((int) Math.floor(r.next() * 1e9), 17), small = new Noise((int) Math.floor(r.next() * 1e9), 7);
		for (int z = -R; z < R; z++) for (int x = -R; x < R; x++) {
			double near = Math.clamp((Math.hypot(x, z) - 5) / 15, 0, 1);
			// Na wprost od startu teren opada, żeby było widać okolicę, a nie ścianę ziemi.
			double view = z < 0 ? Math.max(0, 1 - Math.abs(x + 2) / 15.0) * Math.min(1, -z / 6.0) : 0;
			int t = (int) Math.clamp(Math.round(BASE + near * ((big.get(x, z) - 0.48) * 10 * (1 - view * 0.7) - view * 1.6 + (small.get(x, z) - 0.5) * 2)), 3, H - 14);
			this.tall[(z + R) * S + x + R] = (short) t;
			for (int y = 0; y < t; y++) this.cells[ix(x, y, z)] = y == t - 1 ? TOP : y > t - 5 ? UNDER : DEEP;
		}
		List<int[]> spots = new ArrayList<>();
		// Drzewa zostawiają miejsce na postać i kamerę.
		for (int i = 0; i < 900 && spots.size() < k.trees; i++) {
			int x = (int) Math.floor((r.next() * 2 - 1) * (R - 5)), z = (int) Math.floor((r.next() * 2 - 1) * (R - 5));
			if (Math.hypot(x, z) < 6 || x > -9 && x < 8 && z > -9 && z < 11 || spots.stream().anyMatch(s -> Math.hypot(s[0] - x, s[1] - z) < 5)) continue;
			spots.add(new int[] {x, z});
		}
		for (int[] s : spots) this.tree(s[0], this.ground(s[0], s[1]), s[1], r);
		Noise patch = new Noise((int) Math.floor(r.next() * 1e9), 7);
		for (int z = -R; z < R; z++) for (int x = -R; x < R; x++) {
			if (r.next() < k.density * 2 * patch.get(x, z) && (x != 0 || z != 0) && !(x == -2 && z == 0) && !(Math.abs(x) < 4 && z > 0 && z < 7)) this.put(x, this.ground(x, z), z, (byte) (PLANT + (int) (r.next() * k.plants.size())), false);
		}
	}

	private void disc(Rng r, int x, int y, int z, int n, double holes) {
		for (int i = -n; i <= n; i++) for (int j = -n; j <= n; j++) {
			int d = i * i + j * j;
			if (d <= n * n + (n > 1 ? 1 : 0) && (d < n * n - 1 || r.next() >= holes)) this.put(x + i, y, z + j, LEAF, false);
		}
	}

	private void tree(int x, int y, int z, Rng r) {
		if (this.biome == 1) {
			int n = 1 + (int) (r.next() * 3);
			for (int i = 0; i < n; i++) this.put(x, y + i, z, CACTUS, false);
			return;
		}
		int t = switch (this.biome) {
			case 2 -> 6 + (int) (r.next() * 3);
			case 5 -> 7 + (int) (r.next() * 4);
			case 4 -> 5 + (int) (r.next() * 3);
			default -> 4 + (int) (r.next() * 3);
		};
		for (int i = 0; i < t; i++) this.put(x, y + i, z, LOG, true);
		switch (this.biome) {
			case 2 -> {
				for (int i = 2; i < t; i++) this.disc(r, x, y + i, z, (t - i) % 2 != 0 ? 1 : i < t / 2.0 + 1 ? 2 : 1, 0);
				this.disc(r, x, y + t - 1, z, 1, 0);
				this.put(x, y + t, z, LEAF, false);
				this.put(x, y + t + 1, z, LEAF, false);
			}
			case 3 -> {
				this.disc(r, x, y + t - 1, z, 3, 0.5);
				this.disc(r, x, y + t, z, 3, 0.15);
				this.disc(r, x, y + t + 1, z, 2, 0.2);
			}
			case 4 -> {
				this.disc(r, x, y + t - 1, z, 2, 0.55);
				this.disc(r, x, y + t, z, 2, 0);
				this.disc(r, x, y + t + 1, z, 1, 0);
				for (int i = 0; i < 2; i++) this.put(x + (r.next() < 0.5 ? -1 : 1), y + t - 1, z + (int) (r.next() * 3) - 1, GLOW, true);
			}
			default -> {
				this.disc(r, x, y + t - 2, z, 2, 0.25);
				this.disc(r, x, y + t - 1, z, 2, 0.25);
				this.disc(r, x, y + t, z, 1, 0);
				this.put(x, y + t + 1, z, LEAF, false);
			}
		}
	}

	private static boolean opaque(int b) {
		return b > 0 && b < LEAF || b == GLOW;
	}

	/** Kolor światła w danym miejscu: pora dnia i ciepły blask latarni. */
	int glow(double x, double y, double z) {
		float r = 1, g = 1, b = 1, warm = 0;
		if (this.light != Mood.Light.DAY) {
			boolean night = this.light == Mood.Light.NIGHT;
			r = night ? 0.42f : 1;
			g = night ? 0.48f : 0.82f;
			b = night ? 0.72f : 0.74f;
			double d = Math.sqrt((x + 1.6) * (x + 1.6) + (y - this.lamp - 0.6) * (y - this.lamp - 0.6) + (z - 0.3) * (z - 0.3));
			warm = (float) Mth.square(Math.max(0, 1 - d / 8)) * (night ? 1 : 0.5f);
		}
		return color(Mth.lerp(warm, r, 1), Mth.lerp(warm, g, 0.86f), Mth.lerp(warm, b, 0.6f));
	}

	private static int color(float r, float g, float b) {
		return (int) (r * 255) << 16 | (int) (g * 255) << 8 | (int) (b * 255);
	}

	static int shade(int a, int b, float k) {
		int out = 0xFF000000;
		for (int s = 16; s >= 0; s -= 8) out |= Math.min(255, (int) ((a >> s & 255) * (b >> s & 255) / 255f * k)) << s;
		return out;
	}

	/** Cień drzew i pagórków, liczony raz przy budowie. */
	private float shadow(double x, double y, double z) {
		for (float q = 0.35f; q < 16; q += 0.5f) if (this.solid(x + SUN.x * q, y + SUN.y * q, z + SUN.z * q)) return this.light == Mood.Light.NIGHT ? 0.78f : 0.62f;
		return 1;
	}

	private void quad(int face, float[] xyz, float[] uv, int[] color) {
		if ((this.quads + 1) * 20 > this.data.length) this.data = java.util.Arrays.copyOf(this.data, this.data.length * 2);
		if ((this.quads + 1) * 4 > this.tone.length) this.tone = java.util.Arrays.copyOf(this.tone, this.tone.length * 2);
		if (this.quads + 1 > this.facing.length) this.facing = java.util.Arrays.copyOf(this.facing, this.facing.length * 2);
		for (int i = 0; i < 4; i++) {
			int at = this.quads * 20 + i * 5;
			this.data[at] = xyz[i * 3];
			this.data[at + 1] = xyz[i * 3 + 1];
			this.data[at + 2] = xyz[i * 3 + 2];
			this.data[at + 3] = uv[i * 2];
			this.data[at + 4] = uv[i * 2 + 1];
			this.tone[this.quads * 4 + i] = color[i];
		}
		this.facing[this.quads++] = (byte) face;
	}

	private static float[] uvOf(TextureAtlasSprite s, int from) {
		float[][] c = {{s.getU0(), s.getV1()}, {s.getU1(), s.getV1()}, {s.getU1(), s.getV0()}, {s.getU0(), s.getV0()}};
		float[] out = new float[8];
		for (int i = 0; i < 4; i++) System.arraycopy(c[(i + from) % 4], 0, out, i * 2, 2);
		return out;
	}

	private void mesh(Kind k, Rng r) {
		boolean leafy = this.biome != 4;
		Tile glowing = new Tile("shroomlight");
		for (int z = -R; z < R; z++) for (int x = -R; x < R; x++) {
			// Rogi kwadratu i tak nikną we mgle.
			if (x * x + z * z > R * R) continue;
			int g0 = this.ground(x, z);
			for (int y = Math.max(0, g0 - 7); y < Math.min(H, g0 + 16); y++) {
				byte b = this.cells[ix(x, y, z)];
				if (b == 0) continue;
				if (b >= PLANT) {
					this.plant(k.plants.get(b - PLANT), x + 0.5f + (float) (r.next() - 0.5) * 0.4f, y, z + 0.5f + (float) (r.next() - 0.5) * 0.4f);
					continue;
				}
				for (int f = 0; f < 6; f++) {
					int[] q = FACES[f];
					int nb = this.get(x + q[0], y + q[1], z + q[2]);
					if (opaque(nb) || b == LEAF && nb == LEAF || b == LEAF && !leafy && nb == GLOW || !leafy && nb == LEAF && b != CACTUS || b == CACTUS && nb == CACTUS) continue;
					boolean up = f == 2 || f == 3;
					Tile t = switch (b) {
						case LOG, CACTUS -> up ? k.ring : k.log;
						case LEAF -> k.leaf;
						case GLOW -> glowing;
						case TOP -> f == 2 ? k.top : f == 3 ? k.under : k.side;
						case UNDER -> k.under;
						default -> k.deep;
					};
					this.face(t, f, x, y, z, b == CACTUS && !up ? 1 / 16f : 0, b == GLOW);
				}
			}
		}
	}

	private void face(Tile t, int f, int x, int y, int z, float inset, boolean bright) {
		int[] q = FACES[f];
		float[] xyz = new float[12], lum = new float[4];
		int[] raw = new int[4];
		int a0 = q[0] != 0 ? 1 : 0, a1 = q[2] != 0 ? 1 : 2, open = 0;
		int[] ao = new int[4];
		for (int i = 0; i < 4; i++) {
			int[] c = {q[3 + i * 3], q[4 + i * 3], q[5 + i * 3]};
			int s0 = c[a0] != 0 ? 1 : -1, s1 = c[a1] != 0 ? 1 : -1;
			int e1 = this.near(x, y, z, q, a0, s0, a1, 0), e2 = this.near(x, y, z, q, a0, 0, a1, s1);
			ao[i] = e1 == 1 && e2 == 1 ? 0 : 3 - e1 - e2 - this.near(x, y, z, q, a0, s0, a1, s1);
			open += ao[i];
			xyz[i * 3] = x + c[0] - q[0] * inset;
			xyz[i * 3 + 1] = y + c[1];
			xyz[i * 3 + 2] = z + c[2] - q[2] * inset;
			float lit = f == 2 || f == 4 || f == 1 ? this.shadow(x + 0.5 + (c[0] - 0.5) * 0.9 + q[0] * 0.02, y + 0.5 + (c[1] - 0.5) * 0.9 + q[1] * 0.06, z + 0.5 + (c[2] - 0.5) * 0.9 + q[2] * 0.02) : 1;
			lum[i] = bright ? 1 : AO[ao[i]] * SIDE[f] * lit;
			raw[i] = bright ? 0xFFFFFF : this.glow(xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]);
		}
		// Przekątną prowadzimy tak, żeby cień w rogu nie robił „schodka”.
		int from = ao[0] + ao[2] >= ao[1] + ao[3] ? 0 : 1;
		float[] turned = new float[12];
		int[] plain = new int[4], tinted = new int[4];
		for (int i = 0; i < 4; i++) {
			int j = (i + from) % 4;
			System.arraycopy(xyz, j * 3, turned, i * 3, 3);
			plain[i] = shade(t.overlay == null ? t.tint : 0xFFFFFF, raw[j], lum[j]);
			tinted[i] = shade(t.tint, raw[j], lum[j]);
		}
		this.quad(f, turned, uvOf(this.sprites.map.get(t.name), from), plain);
		if (t.overlay != null) this.quad(f, turned, uvOf(this.sprites.map.get(t.overlay), from), tinted);
	}

	private int near(int x, int y, int z, int[] q, int a0, int s0, int a1, int s1) {
		int[] w = {x + q[0], y + q[1], z + q[2]};
		w[a0] += s0;
		w[a1] += s1;
		int b = this.get(w[0], w[1], w[2]);
		return b > 0 && b < CACTUS ? 1 : 0;
	}

	private void plant(Tile t, float x, float y, float z) {
		float[] uv = uvOf(this.sprites.map.get(t.name), 0);
		float lit = this.shadow(x, y + 0.3, z) * 0.95f;
		int c = shade(t.tint, this.glow(x, y + 0.4, z), lit);
		for (float d : new float[] {0.4f, -0.4f}) this.quad(6, new float[] {x - 0.4f, y, z - d, x + 0.4f, y, z + d, x + 0.4f, y + 0.9f, z + d, x - 0.4f, y + 0.9f, z - d}, uv, new int[] {c, c, c, c});
	}

	/** Latarnia przy starcie: dwa pudełka z tekstury latarni. */
	private void lantern() {
		TextureAtlasSprite s = this.sprites.map.get("lantern");
		this.box(s, 6, 7, 0, new int[] {0, 2, 6, 7}, new int[] {0, 9, 6, 6});
		this.box(s, 4, 2, 7, new int[] {1, 0, 4, 2}, new int[] {1, 10, 4, 4});
	}

	private void box(TextureAtlasSprite s, int w, int h, int y, int[] side, int[] cap) {
		for (int f = 0; f < 6; f++) {
			int[] q = FACES[f], t = f == 2 || f == 3 ? cap : side;
			float[] xyz = new float[12], uv = new float[8];
			int c = shade(0xFFFFFF, 0xFFFFFF, this.light == Mood.Light.DAY ? SIDE[f] : 1);
			for (int i = 0; i < 4; i++) {
				xyz[i * 3] = -1.6f + (q[3 + i * 3] - 0.5f) * w / 16;
				xyz[i * 3 + 1] = this.lamp + (y + q[4 + i * 3] * h) / 16f;
				xyz[i * 3 + 2] = 0.3f + (q[5 + i * 3] - 0.5f) * w / 16;
				uv[i * 2] = s.getU((t[0] + (i == 1 || i == 2 ? t[2] : 0)) / 16f);
				uv[i * 2 + 1] = s.getV((t[1] + (i < 2 ? t[3] : 0)) / 16f);
			}
			this.quad(f, xyz, uv, new int[] {c, c, c, c});
		}
	}

	/** Przepisuje widoczne ściany do bufora. `rise` to sekundy od początku wyrastania terenu. */
	void draw(VertexConsumer out, Vector3f cam, Vector3f ahead, float rise) {
		boolean growing = rise < 2.5f;
		for (int q = 0; q < this.quads; q++) {
			int at = q * 20, f = this.facing[q];
			float x = this.data[at] - cam.x, y = this.data[at + 1] - cam.y, z = this.data[at + 2] - cam.z;
			// Ściany odwrócone tyłem i te za kamerą nie trafiają do karty graficznej.
			if (f < 6 && FACES[f][0] * x + FACES[f][1] * y + FACES[f][2] * z > 0) continue;
			if (x * ahead.x + y * ahead.y + z * ahead.z < -2.5f) continue;
			// Roślina tuż przed kamerą zasłoniłaby postać.
			if (f == 6 && x * x + y * y + z * z < 13) continue;
			for (int i = 0; i < 4; i++) {
				int v = at + i * 5;
				float px = this.data[v], pz = this.data[v + 2], lift = 0;
				if (growing) {
					float k = Math.clamp((rise - (float) Math.sqrt(px * px + pz * pz) * 0.03f) / 0.6f, 0, 1) - 1;
					lift = (2.2f * k * k * k + 1.2f * k * k) * 9;
				}
				out.addVertex(px - cam.x, this.data[v + 1] - cam.y + lift, pz - cam.z, this.tone[q * 4 + i], this.data[v + 3], this.data[v + 4], OverlayTexture.NO_OVERLAY, FULL_LIGHT, 0, 1, 0);
			}
		}
	}

	TextureAtlasSprite plain() {
		return this.sprites.grass;
	}

	int size() {
		return this.quads;
	}
}
