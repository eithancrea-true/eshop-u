"""Star ratings of the 3DS programs.

Linked consoles vote on the eShop-U global server with their account, together with the Wii U store
(item '3ds:<slug>'). Votes of consoles that are not linked stay on this server. Both are added up.
"""
import threading, time

KEEP = 300      # seconds an answer of the global server is reused


class Reviews:
    def __init__(self, store):
        self.store, self.lock = store, threading.Lock()
        self.at, self.lists = 0, {}
        self.local, self.stamp = {}, None

    def _local(self):
        """content id -> [(stars, who, style)] of the votes kept here (not the linked consoles')."""
        with self.store.lock:
            n = self.store.changes
            if n != self.stamp:
                out = {}
                for who, votes in self.store.d['votes'].items():
                    if not who.startswith('s:'):
                        for cid, v in votes.items():
                            if v.get('stars'):
                                out.setdefault(int(cid), []).append((v['stars'], v.get('who') or '', v.get('style') or ''))
                self.local, self.stamp = out, n
            return self.local

    def _refresh(self):
        """Read every rated program's votes from the global server (in the background, few at a time)."""
        j = self.store.api('ratings')
        if not j or not j.get('ok'):
            return
        lists = {}
        for key, (_, n) in (j.get('r') or {}).items():
            if key.startswith('3ds:') and n:
                lists[key] = self._read(key) or self.lists.get(key) or []
        self.lists = lists

    def _read(self, key):
        j = self.store.api('reviews', id=key)
        return [(r['stars'], r.get('who') or '', r.get('style') or '') for r in j.get('reviews') or []] if j and j.get('ok') else None

    def votes(self, it):
        """Every vote of a program, as (stars, who, style): the global server's and the ones here."""
        with self.lock:
            due = time.time() - self.at > KEEP
            if due:
                self.at = time.time()
        if due:
            threading.Thread(target=self._refresh, daemon=True).start()   # never make the eShop wait
        return self.lists.get('3ds:' + it['slug'], []) + self._local().get(it['id'], [])

    def average(self, it):
        rows = self.votes(it)
        return sum(r[0] for r in rows) / len(rows) if rows else 0

    def stars(self, it):
        """star_rating_info. The five counts are needed everywhere: without them the eShop hangs."""
        rows = self.votes(it)
        return dict({'score': round(sum(r[0] for r in rows) / len(rows), 2) if rows else 0, 'votes': len(rows)},
                    **{f'star{k}': sum(r[0] == k for r in rows) for k in range(1, 6)})

    def forget(self, it):
        """After a vote of a linked console: read that program again."""
        key = '3ds:' + it['slug']
        rows = self._read(key)
        if rows is not None:
            self.lists[key] = rows

    def preference(self, it):
        """Who the voters recommend it to, in percent (title page), when somebody said it."""
        rows = self.votes(it)

        def share(i, a, b):
            x, y = sum(r[i] == a for r in rows), sum(r[i] == b for r in rows)
            return {a: round(100 * x / (x + y)), b: 100 - round(100 * x / (x + y))} if x + y else None
        player, style = share(1, 'everyone', 'gamers'), share(2, 'casual', 'intense')
        return {'preference': {'target_player': player, 'play_style': style}} if player and style else {}

    def downloads(self):
        """content id -> consoles/accounts that downloaded it here."""
        out = {}
        with self.store.lock:
            for rows in self.store.d['owned'].values():
                for x in rows:
                    out[x['id']] = out.get(x['id'], 0) + 1
        return out
