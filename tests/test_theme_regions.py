"""The Theme Shop answers each region's HOME menu with its own ids (a Spanish console got the Americas' and stopped)."""
import os
import struct
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'plugin3ds', 'tools'))
import themepack3ds  # noqa: E402
import themes3ds  # noqa: E402
import themesoap3ds as soap  # noqa: E402

AGENT = 'PBOS-8.0/0/11.17.0-50%s/62452/5'
SHOPS = {'USA': ('U', 'MX', 0x000400100002CD00, '0004008C00008F', '0004000000008F00'),
         'EUR': ('E', 'ES', 0x000400100002CE00, '0004008C000098', '0004000000009800'),
         'JPN': ('J', 'JP', 0x000400100002CC00, '0004008C000082', '0004000000008200')}


class Shelf:
    def __init__(self):
        self.got = set()

    def seen(self, address, device):
        pass

    def balance(self, device):
        return 0

    def owned(self, device):
        return self.got

    def add(self, session, address, ids):
        self.got |= set(ids)
        return True

    store = None


class Regions(unittest.TestCase):
    def test_region(self):
        path = '/p01/nsa/x/thmtop/%s/es/top'
        self.assertEqual(themes3ds.region(path % 'ES', None), 'EUR')
        self.assertEqual(themes3ds.region(path % 'MX', None), 'USA')
        self.assertEqual(themes3ds.region(path % 'AE', AGENT % 'E'), 'EUR')      # the console's word goes first

    @unittest.skipUnless(os.path.isfile(themes3ds.STREAM), 'needs spotpass.bin, made on a console')
    def test_pages(self):
        with open(themes3ds.STREAM, 'rb') as f:
            stream = f.read()[12:]
        theme = '%08d' % themes3ds.themes()[0]['id']
        for shop, (letter, country, program, _, _) in SHOPS.items():
            for page in (f'thmtop/{country}/es/top', f'thmlist/{country}/es/{themes3ds.LIST_NAME}', f'thmdtls/{country}/es/{theme}'):
                status, data, _ = themes3ds.answer('/p01/nsa/x/' + page, AGENT % letter)
                self.assertEqual(status, 200)
                self.assertEqual(struct.unpack_from('>Q', themes3ds.crypt(data[0x28:], stream), 0x132)[0], program, (shop, page))

    def test_buying(self):
        """Catalogue, purchase, ticket and download, as each console asks for them."""
        theme = themes3ds.themes()[0]
        tickets = set()
        for shop, (_, country, _, base, own) in SHOPS.items():
            shelf, address = Shelf(), 'address ' + shop

            def ask(service, action, fields):
                fields = {'Region': shop, 'Country': country, 'DeviceId': '1', **fields}
                body = f'<E><Body><n:{action} xmlns:n="u">' + ''.join(f'<{k}>{v}</{k}>' for k, v in fields.items()) + f'</n:{action}></Body></E>'
                return soap.answer('POST', f'/{service}/services/X', body.encode(), 'h', lambda _: None, shelf, address, '')[1]
            packs = soap.packs(shop)
            tid = next(t for t, p in packs.items() if theme['id'] in {x['id'] for x in p['themes'].values()})
            pack, index = packs[tid], theme['id'] % 1000000
            self.assertTrue(all(t.startswith(base) for t in packs))
            number = f"<TIV>{pack['ticket']}.0</TIV>"
            self.assertIn(number, ask('ecs', 'GetAccountStatus', {}))
            listed = ask('ecs', 'AccountListETicketIds', {})
            self.assertIn(number, listed)
            self.assertEqual(listed.count('<TIV>'), len(packs))
            self.assertIn(tid, ask('cas', 'ListTitlesEx', {'TitleId': tid}))
            self.assertIn(f"{theme['id']:08d}", ask('cas', 'ListContentSetsEx', {'TitleId': tid, 'Attributes': 'ITEM_CODE'}))
            for form, path in ((f"item_id={theme['id']}", 'purchase'), (f'card_number={soap.theme_code(theme)}', 'redeem')):
                status, body, _ = soap.answer('POST', f'/ninja/ws/{country}/title/{own}/aocs/!{path}', form.encode(), 'h', lambda _: None, shelf, address, '')
                self.assertEqual(status, 200)
                self.assertIn(tid, body)
            self.assertIn(tid, soap.answer('POST', '/ninja/ws/redeemable_card/!check', f'card_number={soap.theme_code(theme)}'.encode(), 'h', lambda _: None, shelf, address, '')[1])
            ticket = themepack3ds.ticket(int(tid, 16), pack['ticket'], [0, index])
            self.assertEqual(struct.unpack_from('>Q', ticket, 0x1DC)[0], int(tid, 16))
            tickets.add(pack['ticket'])
            status, tmd, _ = soap.answer('GET', f'/ccs/download/{tid}/tmd', b'', 'h', print, shelf, address, '')
            self.assertEqual((status, struct.unpack_from('>Q', tmd, 0x18C)[0]), (200, int(tid, 16)))
            content = soap.answer('GET', f"/ccs/download/{tid}/{pack['contents'][index][0]:08X}", b'', 'h', print, shelf, address, '')
            self.assertEqual(struct.unpack_from('<Q', content[1], 0x118)[0], int(tid, 16))
        self.assertEqual(len(tickets), 3)

    def test_names(self):
        files = {shop: themepack3ds.index_files({1: {'name': 'A'}}, lambda t: b'', shop) for shop in SHOPS}
        self.assertIn('ContentInfoArchive_EUR_es.bin', files['EUR'])
        self.assertIn('ContentInfoArchive_AUS_en.bin', files['EUR'])
        self.assertIn('ContentInfoArchive_JPN_ja.bin', files['JPN'])
        self.assertNotIn('ContentInfoArchive_USA_es.bin', files['EUR'])


if __name__ == '__main__':
    unittest.main()
