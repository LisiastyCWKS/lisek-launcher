package dev.lisek.hud;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Base64;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Stream;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.texture.Base64TextureProvider2d;
import net.minecraft.core.ClientAsset;
import net.minecraft.network.chat.Component;
import net.minecraft.world.phys.Vec3;

/** Połączenie z serwerem społeczności. Adres i token sesji podaje launcher w zmiennych środowiskowych. */
public final class Social {
	public record Friend(String uuid, String name, boolean online, String detail) {}
	public record Message(String peer, boolean mine, String text) {}
	private record Pos(String name, String dim, Vec3 at, long time) {}
	private record Cosmetic(String hat, ClientAsset.Texture cape) {}

	private static final String URL = env("LISEK_SOCIAL_URL"), TOKEN = env("LISEK_SOCIAL_TOKEN");
	private static final boolean SHARE = "1".equals(env("LISEK_SHARE_POSITION"));
	/** Zgoda gracza na pokazanie znajomym adresu serwera, żeby mogli dołączyć. */
	private static final boolean SHARE_SERVER = "1".equals(env("LISEK_SHARE_SERVER"));
	/** Zastępczy adres używany tylko przez test kliencki, który działa w świecie jednoosobowym. */
	private static final String TEST_SERVER = System.getProperty("lisek.hud.testServer", "");
	private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
	private static final Cosmetic NONE = new Cosmetic("none", null);
	private static final Map<String, Cosmetic> COSMETICS = new ConcurrentHashMap<>();
	private static final Map<String, Pos> POSITIONS = new ConcurrentHashMap<>();
	public static volatile List<Friend> friends = List.of();
	public static final List<Message> CHAT = new CopyOnWriteArrayList<>();
	private static volatile WebSocket socket;
	private static volatile boolean stopped;
	private static String me = "", lastServer = "";
	private static int ticks;

	private static String env(String k) {
		String v = System.getenv(k);
		return v == null ? "" : v;
	}

	public static boolean configured() {
		return !URL.isEmpty() && !TOKEN.isEmpty();
	}

	public static boolean online() {
		return socket != null;
	}

	static void start() {
		if (configured()) connect(2);
	}

	static void stop() {
		stopped = true;
		if (socket != null) socket.abort();
	}

	private static void connect(int delay) {
		HTTP.newWebSocketBuilder().header("Authorization", "Bearer " + TOKEN).connectTimeout(Duration.ofSeconds(10))
			.buildAsync(URI.create(URL.replaceFirst("^http", "ws") + "/ws"), new Listener())
			.whenComplete((ws, e) -> {
				if (e != null) retry(delay);
				else {
					socket = ws;
					loadFriends();
				}
			});
	}

	private static void retry(int delay) {
		socket = null;
		if (stopped) return;
		Thread.ofVirtual().start(() -> {
			try {
				Thread.sleep(Duration.ofSeconds(delay));
			} catch (InterruptedException e) {
				return;
			}
			if (!stopped) connect(Math.min(delay * 2, 60));
		});
	}

	private static final class Listener implements WebSocket.Listener {
		private final StringBuilder buf = new StringBuilder();

		@Override
		public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
			this.buf.append(data);
			if (last) {
				try {
					receive(JsonParser.parseString(this.buf.toString()).getAsJsonObject());
				} catch (RuntimeException e) {
					LisekHud.LOG.debug("Niezrozumiała wiadomość", e);
				}
				this.buf.setLength(0);
			}
			ws.request(1);
			return null;
		}

		@Override
		public CompletionStage<?> onClose(WebSocket ws, int code, String reason) {
			retry(3);
			return null;
		}

		@Override
		public void onError(WebSocket ws, Throwable e) {
			retry(3);
		}
	}

	private static void receive(JsonObject o) {
		switch (o.get("t").getAsString()) {
			case "friends_changed", "presence" -> loadFriends();
			case "pos" -> POSITIONS.put(o.get("uuid").getAsString(), new Pos(o.get("name").getAsString(), o.get("dim").getAsString(),
				new Vec3(o.get("x").getAsDouble(), o.get("y").getAsDouble(), o.get("z").getAsDouble()), System.currentTimeMillis()));
			case "chat" -> {
				String from = o.get("from").getAsString(), text = o.get("text").getAsString();
				boolean mine = from.equals(me);
				CHAT.add(new Message(mine ? o.get("to").getAsString() : from, mine, text));
				if (CHAT.size() > 300) CHAT.removeFirst();
				if (!mine) {
					Minecraft mc = Minecraft.getInstance();
					// Component.literal nie interpretuje treści, więc wiadomość nie wstawi odnośników ani poleceń.
					mc.execute(() -> {
						if (mc.player != null) mc.player.sendSystemMessage(Component.literal("[Lisek] " + o.get("name").getAsString() + ": " + text));
					});
				}
			}
			default -> {}
		}
	}

	private static void loadFriends() {
		HttpRequest rq = HttpRequest.newBuilder(URI.create(URL + "/friends")).header("Authorization", "Bearer " + TOKEN).timeout(Duration.ofSeconds(10)).build();
		HTTP.sendAsync(rq, HttpResponse.BodyHandlers.ofString()).thenAccept(r -> {
			if (r.statusCode() != 200) return;
			JsonObject o = JsonParser.parseString(r.body()).getAsJsonObject();
			me = o.getAsJsonObject("me").get("uuid").getAsString();
			JsonArray a = o.getAsJsonArray("friends");
			friends = a.asList().stream().map(x -> x.getAsJsonObject()).filter(x -> x.get("state").getAsString().equals("friend"))
				.map(x -> new Friend(x.get("uuid").getAsString(), x.get("name").getAsString(), x.get("online").getAsBoolean(), x.get("detail").getAsString())).toList();
			Set<String> ids = new HashSet<>();
			friends.forEach(f -> ids.add(f.uuid));
			POSITIONS.keySet().retainAll(ids);
		});
	}

	private static void send(JsonObject o) {
		WebSocket s = socket;
		if (s != null) s.sendText(o.toString(), true).exceptionally(e -> null);
	}

	public static void chat(String to, String text) {
		JsonObject o = new JsonObject();
		o.addProperty("t", "chat");
		o.addProperty("to", to);
		o.addProperty("text", text);
		send(o);
	}

	static void tick(Minecraft mc) {
		if (socket == null || ++ticks % 10 != 0) return;
		var server = mc.getCurrentServer();
		String ip = server == null ? TEST_SERVER : server.ip;
		String addr = mc.level == null ? "" : ip.toLowerCase(java.util.Locale.ROOT);
		if (!addr.equals(lastServer) || ticks % 600 == 10) {
			lastServer = addr;
			JsonObject st = new JsonObject();
			st.addProperty("t", "status");
			st.addProperty("detail", !addr.isEmpty() ? "Gra na serwerze" : mc.level != null ? "Gra jednoosobowa" : "W menu gry");
			// Adres trafia do znajomych tylko za zgodą gracza. Gra lokalna i LAN i tak nie są dostępne z zewnątrz.
			boolean local = addr.isEmpty() || addr.startsWith("localhost") || addr.startsWith("127.") || server != null && server.isLan();
			if (SHARE_SERVER && !local) {
				JsonObject join = new JsonObject();
				join.addProperty("address", addr);
				join.addProperty("mc", net.minecraft.SharedConstants.getCurrentVersion().name());
				st.add("join", join);
			}
			send(st);
			if (addr.isEmpty() && SHARE) {
				JsonObject off = new JsonObject();
				off.addProperty("t", "pos");
				send(off);
				POSITIONS.clear();
			}
		}
		if (SHARE && !addr.isEmpty() && mc.player != null) {
			JsonObject p = new JsonObject();
			p.addProperty("t", "pos");
			p.addProperty("server", sha256(addr));
			p.addProperty("dim", mc.player.level().dimension().identifier().toString());
			p.addProperty("x", mc.player.getX());
			p.addProperty("y", mc.player.getY());
			p.addProperty("z", mc.player.getZ());
			send(p);
		}
		if (ticks % 40 == 0) loadCosmetics(mc);
		if (ticks % 6000 == 0) COSMETICS.clear();
	}

	private static String sha256(String s) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
		} catch (java.security.NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}

	private static void loadCosmetics(Minecraft mc) {
		// W menu głównym widać własną postać i znajomych.
		Stream<String> who = mc.level != null ? mc.level.players().stream().map(p -> p.getUUID().toString()) : Stream.concat(Stream.of(mc.getUser().getProfileId().toString()), friends.stream().map(Friend::uuid));
		List<String> ids = who.filter(u -> !COSMETICS.containsKey(u)).limit(100).toList();
		if (ids.isEmpty()) return;
		ids.forEach(u -> COSMETICS.put(u, NONE));
		HTTP.sendAsync(HttpRequest.newBuilder(URI.create(URL + "/cosmetics?uuids=" + String.join(",", ids))).timeout(Duration.ofSeconds(10)).build(), HttpResponse.BodyHandlers.ofString()).thenAccept(r -> {
			if (r.statusCode() != 200) return;
			JsonObject o = JsonParser.parseString(r.body()).getAsJsonObject();
			for (String u : o.keySet()) {
				JsonObject c = o.getAsJsonObject(u);
				String hat = c.get("hat").getAsString();
				COSMETICS.put(u, new Cosmetic(hat, null));
				if (c.get("cape").getAsBoolean()) loadCape(mc, u, hat);
			}
		});
	}

	private static void loadCape(Minecraft mc, String uuid, String hat) {
		String url = URL + "/cape/" + uuid;
		HTTP.sendAsync(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(10)).build(), HttpResponse.BodyHandlers.ofByteArray()).thenAccept(r -> {
			if (r.statusCode() != 200 || r.body().length > 2 << 20) return;
			mc.execute(() -> {
				var id = LisekHud.id("cape/" + uuid.toLowerCase(java.util.Locale.ROOT));
				mc.getTextureManager().registerProvider(id, new Base64TextureProvider2d(Base64.getEncoder().encodeToString(r.body())));
				COSMETICS.put(uuid, new Cosmetic(hat, new ClientAsset.DownloadedTexture(id, url)));
			});
		});
	}

	public static ClientAsset.Texture cape(UUID u) {
		return COSMETICS.getOrDefault(u.toString(), NONE).cape;
	}

	public static String hat(UUID u) {
		return COSMETICS.getOrDefault(u.toString(), NONE).hat;
	}

	/** Rysuje nick i odległość znajomych. Dotyczy tylko osób, które same włączyły udostępnianie pozycji. */
	static void drawFriends(GuiGraphicsExtractor g) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.player == null || mc.level == null || POSITIONS.isEmpty()) return;
		long now = System.currentTimeMillis();
		String dim = mc.level.dimension().identifier().toString();
		for (var e : POSITIONS.entrySet()) {
			Pos p = e.getValue();
			if (now - p.time > 5000 || !p.dim.equals(dim)) continue;
			// Gdy gracz jest wczytany, używamy jego płynnej pozycji.
			Vec3 at = p.at;
			for (var pl : mc.level.players()) if (pl.getUUID().toString().equals(e.getKey())) at = pl.position();
			double dist = at.distanceTo(mc.player.position());
			at = at.add(0, 2.3, 0);
			Vec3 cam = mc.gameRenderer.mainCamera().position();
			if (new Vec3(mc.gameRenderer.mainCamera().forwardVector().x(), mc.gameRenderer.mainCamera().forwardVector().y(), mc.gameRenderer.mainCamera().forwardVector().z()).dot(at.subtract(cam)) <= 0) continue;
			Vec3 s = mc.gameRenderer.projectPointToScreen(at);
			int x = (int) ((s.x + 1) / 2 * g.guiWidth()), y = (int) ((1 - s.y) / 2 * g.guiHeight());
			String t = p.name + "  " + Math.round(dist) + " m";
			int w = mc.font.width(t);
			g.fill(x - w / 2 - 3, y - 6, x + w / 2 + 3, y + 6, 0x90101318);
			g.text(mc.font, t, x - w / 2, y - 4, 0xFFFFB066);
		}
	}
}
