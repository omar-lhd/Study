import unittest
import xp_sim as X

class EconomyTests(unittest.TestCase):
    def test_focus_curve_reference_points(self):
        self.assertEqual(X.floor(X.focus_curve(60)),48)
        self.assertEqual(X.floor(X.focus_curve(120)),78)
        self.assertEqual(X.floor(X.focus_curve(180)),96)
        self.assertEqual(X.floor(X.focus_curve(300)),108)
        self.assertEqual(X.floor(X.focus_curve(600)),108)

    def test_focus_is_split_invariant(self):
        self.assertEqual(X.focus_delta(0,120),X.focus_delta(0,60)+X.focus_delta(60,60))
        self.assertEqual(X.focus_delta(0,300),sum(X.focus_delta(x,60) for x in (0,60,120,180,240)))

    def test_microtasks_are_capped(self):
        tasks=[dict(est=2,high=False,ontime=False,elapsed_minutes=30,completed_minute=i) for i in range(30)]
        self.assertEqual(X.task_xp(tasks,0),(3,0))

    def test_task_reward_daily_cap(self):
        tasks=[dict(est=150,high=True,ontime=True,elapsed_minutes=10000,completed_minute=i) for i in range(100)]
        xp,_=X.task_xp(tasks,300)
        self.assertLessEqual(xp,X.TASK_CAP)

    def test_task_dwell_reduces_instant_completion(self):
        tasks=[dict(est=120,high=False,ontime=False,elapsed_minutes=3,completed_minute=i) for i in range(5)]
        xp,_=X.task_xp(tasks,0)
        self.assertLess(xp,5)

    def test_streak_bonus_bands(self):
        self.assertEqual([X.streak_bonus(i) for i in (1,4,5,14,15)], [4,4,6,6,8])
        self.assertEqual(X.STREAK_MILESTONES[3],10)

    def test_48h_cycle_is_one_window_not_one_award_per_session(self):
        # Multiple sessions are aggregated into one 48-hour total before this function is called.
        streak,xp,milestone=X.close_streak_cycle(4,25)
        self.assertEqual((streak,xp,milestone),(5,6,False))

    def test_missed_48h_cycle_resets_chain_without_negative_xp(self):
        self.assertEqual(X.close_streak_cycle(8,19),(0,0,False))

    def test_solo_and_group_quality_threshold_is_identical(self):
        self.assertTrue(X.is_quality_session(40))
        self.assertFalse(X.is_quality_session(39))

    def test_no_automatic_onboarding_rewards(self):
        a,history=X.simulate_user('limited_social',1,123)
        self.assertNotIn('onboarding',a.category)
        self.assertNotIn('onboarding',a.category.keys())

    def test_recurring_daily_cap(self):
        a,history=X.simulate_user('high',30,456)
        self.assertTrue(all(row['daily_recurring']<=X.RECURRING_DAILY_CAP for row in history))

if __name__=='__main__': unittest.main()