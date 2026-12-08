import importlib.util
import os
import tempfile
import unittest


spec = importlib.util.spec_from_file_location(
    "eshopu_admin", os.path.join(os.path.dirname(__file__), "..", "server", "admin.py"))
admin = importlib.util.module_from_spec(spec)
spec.loader.exec_module(admin)


class AdminManagementTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.old = admin.CACHE, admin.CATALOG, admin.USERS, admin.STATS, admin.REVIEWS
        self.addCleanup(self.restore)
        admin.CACHE = self.tmp.name
        admin.CATALOG = os.path.join(self.tmp.name, "catalog.json")
        admin.USERS = os.path.join(self.tmp.name, "users.json")
        admin.STATS = os.path.join(self.tmp.name, "stats.json")
        admin.REVIEWS = os.path.join(self.tmp.name, "reviews.json")
        admin.write_json(admin.CATALOG, {
            "items": [{"id": "a"}, {"id": "b"}],
            "news": [], "sections": [{"items": ["b", "a"]}],
        })

    def restore(self):
        admin.CACHE, admin.CATALOG, admin.USERS, admin.STATS, admin.REVIEWS = self.old

    def test_drafts_stay_private_until_manually_published(self):
        admin.api_draft_save({"title": "Upcoming", "body": "Hello", "planned": "2030-01-02T03:04"})
        draft = admin.api_news({})["drafts"][0]
        self.assertEqual(admin.catalog()["news"], [])
        self.assertEqual(admin.api_overview({})["drafts"], 1)
        admin.api_draft_save({"id": draft["id"], "title": "Updated", "planned": ""})
        admin.api_draft_publish({"id": draft["id"]})
        self.assertEqual(admin.catalog()["news"][0]["title"], "Updated")
        self.assertEqual(admin.api_news({})["drafts"], [])
        with self.assertRaises(ValueError):
            admin.api_draft_publish({"id": draft["id"]})

    def test_draft_validation_and_delete(self):
        with self.assertRaises(ValueError):
            admin.api_draft_save({"title": "News", "planned": "not a date"})
        with self.assertRaises(ValueError):
            admin.api_draft_save({"id": "missing", "title": "News"})
        admin.api_draft_save({"title": "News"})
        draft = admin.api_news({})["drafts"][0]
        admin.api_draft_del({"id": draft["id"]})
        self.assertEqual(admin.api_news({})["drafts"], [])
        self.assertEqual(admin.catalog()["news"], [])

    def test_catalog_order_preserves_curated_sections(self):
        admin.api_item_move({"id": "b", "direction": "up"})
        c = admin.catalog()
        self.assertEqual([item["id"] for item in c["items"]], ["b", "a"])
        self.assertEqual(c["sections"][0]["items"], ["b", "a"])
        with self.assertRaises(ValueError):
            admin.api_item_move({"id": "b", "direction": "up"})
        with self.assertRaises(ValueError):
            admin.api_item_move({"id": "missing", "direction": "down"})

    def test_overview_uses_recorded_metrics(self):
        admin.write_json(admin.USERS, {"one": {"visits": 3}, "two": {"visits": 2}})
        admin.write_json(admin.STATS, {"downloads": {"a.wps": 2, "b.wps": 5}})
        result = admin.api_overview({})
        self.assertEqual(result["visits"], 5)
        self.assertEqual(result["downloads"], 7)
        self.assertEqual(result["popular"], [("b.wps", 5), ("a.wps", 2)])

    def test_featured_order_is_global_only(self):
        c = admin.catalog()
        c["featured"] = ["a", "b"]
        admin.write_json(admin.CATALOG, c)
        old_mode = admin.MODE
        self.addCleanup(setattr, admin, "MODE", old_mode)
        admin.MODE = "server"
        with self.assertRaises(ValueError):
            admin.api_featured_move({"id": "b", "direction": "up"})
        admin.MODE = "global"
        admin.api_featured_move({"id": "b", "direction": "up"})
        self.assertEqual(admin.catalog()["featured"], ["b", "a"])
        with self.assertRaises(ValueError):
            admin.api_featured_move({"id": "b", "direction": "up"})


if __name__ == "__main__":
    unittest.main()
