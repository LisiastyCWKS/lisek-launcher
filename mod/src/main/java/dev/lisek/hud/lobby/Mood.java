package dev.lisek.hud.lobby;

import java.time.LocalTime;

/** Ustawienia menu z postacią, zapisywane razem z resztą konfiguracji moda. */
public final class Mood {
	public enum Light { DAY, DUSK, NIGHT }

	/** Numer krainy, -1 to kraina profilu, a -2 losowa. */
	public int land = -1;
	/** 0 jak za oknem, 1 dzień, 2 zachód, 3 noc. */
	public int time = 0;
	/** 0 losowe, 1 przybiega, 2 spada z nieba, 3 od razu stoi. */
	public int arrive = 0;
	public boolean foxes = true, friends = true;

	static final String[] TIMES = {"Jak za oknem", "Dzień", "Zachód słońca", "Noc"}, ARRIVALS = {"Losowe", "Przybiega", "Spada z nieba", "Od razu stoi"};
	private static final int ROLL = (int) (Math.random() * Land.NAMES.length);

	public String landName() {
		return this.land == -1 ? "Jak w profilu" : this.land == -2 ? "Losowa" : Land.NAMES[this.land];
	}

	public String timeName() {
		return TIMES[this.time];
	}

	public String arriveName() {
		return ARRIVALS[this.arrive];
	}

	public void nextLand() {
		this.land = this.land + 1 >= Land.NAMES.length ? -2 : this.land + 1;
	}

	public void nextTime() {
		this.time = (this.time + 1) % TIMES.length;
	}

	public void nextArrive() {
		this.arrive = (this.arrive + 1) % ARRIVALS.length;
	}

	/** Ręcznie zepsuty plik nie może wywrócić menu. */
	public void fix() {
		this.land = Math.clamp(this.land, -2, Land.NAMES.length - 1);
		this.time = Math.clamp(this.time, 0, TIMES.length - 1);
		this.arrive = Math.clamp(this.arrive, 0, ARRIVALS.length - 1);
	}

	Light light() {
		if (this.time > 0) return Light.values()[this.time - 1];
		float h = LocalTime.now().toSecondOfDay() / 3600f;
		return h < 5.5f || h >= 20.5f ? Light.NIGHT : h < 7.5f || h >= 18 ? Light.DUSK : Light.DAY;
	}

	/** Ziarno świata. Dla wybranej krainy szukamy takiego, z którego ona wychodzi. */
	String seed(String profile) {
		if (this.land == -1) return profile;
		int want = this.land == -2 ? ROLL : this.land;
		for (int i = 0; ; i++) if (Land.biomeOf(profile + "/" + i) == want) return profile + "/" + i;
	}
}
