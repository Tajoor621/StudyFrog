import unittest
from check_size import LIMIT, summarize


class SizeGuard(unittest.TestCase):
    def test_only_above_limit_fails(self):
        entries = [('boundary', LIMIT), ('large', LIMIT+1), ('pointer', 132)]
        self.assertEqual(summarize(entries), (2*LIMIT+133, [entries[1]]))
