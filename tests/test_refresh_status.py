import unittest
from refresh_status import build_receipt


class RefreshReceiptTests(unittest.TestCase):
    def payload(self, stale):
        return {'data_asof':'20261127','fingerprint':'snapshot','quality':{
            'latest_complete':34,'target_count':34,'expected_date':'20261130','is_stale':stale}}

    def test_receipt_identifies_this_run_and_honestly_reports_stale_data(self):
        r=build_receipt(self.payload(True),123)
        self.assertEqual(r['run_id'],'123')
        self.assertEqual(r['data_asof'],'20261127')
        self.assertTrue(r['is_stale'])
        self.assertIn('日期可能保持不变',r['message'])
        self.assertEqual(r['fingerprint'],'snapshot')

    def test_success_does_not_invent_a_new_data_date(self):
        r=build_receipt(self.payload(False),'456')
        self.assertIn('2026-11-27',r['message'])
        self.assertNotIn('日期可能保持不变',r['message'])

    def test_missing_or_untrusted_run_id_cannot_be_published(self):
        for run_id in ['',None,'-1','a\n123']:
            with self.assertRaises(ValueError):build_receipt(self.payload(False),run_id)


if __name__=='__main__':unittest.main()
