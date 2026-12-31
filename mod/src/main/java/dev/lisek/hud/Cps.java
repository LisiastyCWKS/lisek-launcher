package dev.lisek.hud;

import java.util.ArrayDeque;

public final class Cps {
	private static final ArrayDeque<Long> LEFT = new ArrayDeque<>(), RIGHT = new ArrayDeque<>();

	public static void click(boolean left) {
		(left ? LEFT : RIGHT).add(System.nanoTime());
	}

	public static int count(boolean left) {
		ArrayDeque<Long> q = left ? LEFT : RIGHT;
		long limit = System.nanoTime() - 1_000_000_000L;
		while (!q.isEmpty() && q.peek() < limit) q.poll();
		return q.size();
	}
}
