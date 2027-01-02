package dev.lisek.hud;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import dev.lisek.hud.lobby.Mood;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import net.fabricmc.loader.api.FabricLoader;

/** Ustawienia zapisywane w config/lisek-hud.json. */
public final class Config {
	public static final class Entry {
		public boolean on;
		/** Położenie jako ułamek wolnego miejsca, dzięki czemu układ przetrwa zmianę rozmiaru okna. */
		public float x, y;
		public float scale = 1;

		Entry(boolean on, float x, float y) {
			this.on = on;
			this.x = x;
			this.y = y;
		}
	}

	public Map<String, Entry> modules = new LinkedHashMap<>();
	public int crosshairSize = 5, crosshairGap = 2;
	public float zoom = 4;
	/** Menu główne z postacią. */
	public Mood lobby = new Mood();

	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
	private static final Path FILE = FabricLoader.getInstance().getConfigDir().resolve("lisek-hud.json");
	private static Config instance;

	public static Config get() {
		if (instance == null) instance = load();
		return instance;
	}

	public Entry entry(String id, boolean on, float x, float y) {
		return this.modules.computeIfAbsent(id, k -> new Entry(on, x, y));
	}

	private static Config load() {
		Config c = null;
		try {
			if (Files.exists(FILE)) c = GSON.fromJson(Files.readString(FILE), Config.class);
		} catch (IOException | RuntimeException e) {
			LisekHud.LOG.warn("Uszkodzona konfiguracja HUD, wracam do domyślnej", e);
		}
		if (c == null) c = new Config();
		if (c.modules == null) c.modules = new LinkedHashMap<>();
		c.modules.values().removeIf(v -> v == null);
		for (Entry e : c.modules.values()) {
			e.x = Math.clamp(e.x, 0, 1);
			e.y = Math.clamp(e.y, 0, 1);
			e.scale = Math.clamp(e.scale, 0.5f, 3);
		}
		c.crosshairSize = Math.clamp(c.crosshairSize, 1, 20);
		c.crosshairGap = Math.clamp(c.crosshairGap, 0, 10);
		if (c.lobby == null) c.lobby = new Mood();
		c.lobby.fix();
		c.zoom = Math.clamp(c.zoom, 1.5f, 20);
		return c;
	}

	public void save() {
		try {
			Files.createDirectories(FILE.getParent());
			Files.writeString(FILE, GSON.toJson(this));
		} catch (IOException e) {
			LisekHud.LOG.warn("Nie udało się zapisać konfiguracji HUD", e);
		}
	}
}
