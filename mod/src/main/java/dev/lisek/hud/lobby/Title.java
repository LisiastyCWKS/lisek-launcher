package dev.lisek.hud.lobby;

import com.mojang.blaze3d.platform.InputConstants;
import dev.lisek.hud.Config;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Supplier;
import net.fabricmc.fabric.api.client.rendering.v1.PictureInPictureRendererRegistry;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.ScreenKeyboardEvents;
import net.fabricmc.fabric.api.client.screen.v1.ScreenMouseEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.util.Util;

/** Układ menu głównego ze sceną: przyciski gry po lewej, a nasze małe przyciski w prawym dolnym rogu. */
public final class Title {
	private static final int ROW = 20, GAP = 4;
	private static boolean bare;
	private static int open;
	private static long since;
	private static List<AbstractWidget> vanilla = List.of();

	private Title() {}

	public static void register() {
		PictureInPictureRendererRegistry.register(ctx -> new LobbyRenderer());
		ScreenEvents.AFTER_INIT.register((mc, screen, w, h) -> {
			if (screen instanceof TitleScreen && Lobby.active()) arrange(screen, w, h);
		});
	}

	/** Środek kolumny z przyciskami. W wąskim oknie zostają na środku, tak jak w zwykłej grze. */
	static int center(int width) {
		return width < 380 ? width / 2 : Math.max(134, Math.round(width * 0.27f));
	}

	/** Szerokość podawana logo i napisowi obok niego, które same ustawiają się na jej środku. */
	public static int width(int width) {
		return Lobby.active() ? 2 * center(width) : width;
	}

	public static boolean hidden() {
		return bare && Lobby.active();
	}

	/** Otwarty wybór świata: reszta menu znika, żeby było widać krainę i postać. */
	public static boolean choosing() {
		return open == 1 && Lobby.active() && Minecraft.getInstance().gui.screen() instanceof TitleScreen;
	}

	/** Ile miejsca po prawej zajmuje lista emotek. */
	static int taken() {
		return open == 2 ? 80 : 0;
	}

	private static void arrange(Screen screen, int w, int h) {
		bare = false;
		open = 0;
		since = Util.getMillis();
		List<AbstractWidget> all = Screens.getWidgets(screen);
		int shift = center(w) - w / 2;
		// Napis z prawami autorskimi zostaje w rogu.
		for (AbstractWidget b : all) if (b.getY() < h - 12) b.setX(b.getX() + shift);

		vanilla = all.stream().filter(AbstractWidget::isVisible).toList();
		Lobby lobby = Lobby.get();
		Mood mood = Config.get().lobby;
		List<AbstractWidget> world = new ArrayList<>(), moves = new ArrayList<>();
		boolean narrow = w < 380;
		// W wąskim oknie dół zajmują przyciski gry, więc nasze idą na górę i otwierają się w dół.
		int y = narrow ? 4 : h - 34, x = w - 6, step = narrow ? -(ROW + 2) : ROW + 2;
		Button hide = button(x - 40, y, 40, "Ukryj", b -> bare = true);
		Button emotes = button(x - 40 - GAP - 50, y, 50, "Emotki", b -> toggle(world, moves, 2));
		Button land = button(x - 40 - GAP * 2 - 100, y, 50, "Świat", b -> toggle(world, moves, 1));
		all.add(land);
		all.add(emotes);
		all.add(hide);

		String[] names = {"Pomachaj", "Klaszcz", "Tańcz", "Usiądź"};
		for (int i = 0; i < names.length; i++) {
			Lobby.Emote e = Lobby.Emote.values()[i];
			moves.add(button(x - 74, y - (narrow ? i + 1 : names.length - i) * step - (narrow ? -2 : 2), 74, names[i], b -> {
				lobby.emote(e);
				toggle(world, moves, 0);
			}));
		}
		List<Supplier<String>> texts = List.of(() -> "Kraina: " + mood.landName(), () -> "Pora: " + mood.timeName(), () -> "Wejście: " + mood.arriveName(),
			() -> "Lisy: " + (mood.foxes ? "tak" : "nie"), () -> "Znajomi obok: " + (mood.friends ? "tak" : "nie"));
		List<Runnable> acts = List.of(mood::nextLand, mood::nextTime, mood::nextArrive, () -> mood.foxes = !mood.foxes, () -> mood.friends = !mood.friends);
		for (int i = 0; i < acts.size(); i++) {
			int n = i;
			world.add(button(x - 148, y - (narrow ? i + 1 : acts.size() - i) * step - (narrow ? -2 : 2), 148, texts.get(i).get(), b -> {
				acts.get(n).run();
				b.setMessage(Component.literal(texts.get(n).get()));
				Config.get().save();
				lobby.changed();
			}));
		}
		all.addAll(world);
		all.addAll(moves);
		toggle(world, moves, 0);

		ScreenEvents.remove(screen).register(s -> lobby.release());
		ScreenEvents.afterExtract(screen).register(Title::hints);
		ScreenKeyboardEvents.allowKeyPress(screen).register((s, e) -> {
			if (bare) {
				if (e.key() == InputConstants.KEY_H || e.key() == InputConstants.KEY_ESCAPE) bare = false;
				else lobby.key(e, true, false);
				return false;
			}
			if (e.key() == InputConstants.KEY_H) {
				bare = true;
				s.setFocused(null);
				return false;
			}
			if (e.key() == InputConstants.KEY_ESCAPE && open != 0) {
				toggle(world, moves, 0);
				return false;
			}
			return !lobby.key(e, true, s.getFocused() != null);
		});
		ScreenKeyboardEvents.allowKeyRelease(screen).register((s, e) -> {
			lobby.key(e, false, false);
			return true;
		});
		ScreenMouseEvents.allowMouseClick(screen).register((s, e) -> {
			if (!bare) return true;
			if (e.isLeftMouse()) lobby.press(e.x(), e.y());
			return false;
		});
		ScreenMouseEvents.afterMouseClick(screen).register((s, e, used) -> {
			if (used || bare || !e.isLeftMouse()) return used;
			s.setFocused(null);
			if (open == 2) toggle(world, moves, 0);
			lobby.press(e.x(), e.y());
			return true;
		});
		ScreenMouseEvents.allowMouseRelease(screen).register((s, e) -> {
			if (e.isLeftMouse()) lobby.lift();
			return true;
		});
		ScreenMouseEvents.afterMouseScroll(screen).register((s, mx, my, dx, dy, used) -> used || lobby.scroll(dy));
	}

	private static Button button(int x, int y, int w, String text, Button.OnPress act) {
		return Button.builder(Component.literal(text), act).bounds(x, y, w, ROW).build();
	}

	private static void toggle(List<AbstractWidget> world, List<AbstractWidget> moves, int which) {
		open = open == which ? 0 : which;
		for (AbstractWidget b : vanilla) b.setVisible(open != 1);
		for (AbstractWidget b : world) b.setVisible(open == 1);
		for (AbstractWidget b : moves) b.setVisible(open == 2);
	}

	/** Podpowiedź przy pierwszych sekundach i po ukryciu menu. */
	private static void hints(Screen screen, GuiGraphicsExtractor g) {
		long age = Util.getMillis() - since;
		if (bare || open != 0 || screen.width < 380 || age > 14000) return;
		float a = Math.clamp(Math.min((age - 1500) / 600f, (14000 - age) / 800f), 0, 1);
		if (a < 0.05f) return;
		var font = Minecraft.getInstance().font;
		String t = "WASD – chodzenie, złap postać myszą";
		int w = font.width(t), x = screen.width - 6 - w, y = screen.height - 47;
		g.fill(x - 4, y - 2, x + w + 2, y + 10, (int) (a * 0x90) << 24 | 0x101318);
		g.text(font, t, x, y, (int) (a * 255) << 24 | 0xFFE9D6);
	}
}
