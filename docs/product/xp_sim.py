#!/usr/bin/env python3
"""Nafas XP economy v2: event-driven synthetic simulation.

This is a proposed-economy model, not production telemetry. It intentionally
models only the v1 recurring sources (verified focus, task completion, declared
session goals, quality sessions, 48-hour streak cycles) plus one-time
achievements. Daily-plan, weekly-goal, peer-help, and group-objective bonuses
remain disabled until their source events exist and are approved.
"""
from __future__ import annotations
import json, math, random
from collections import defaultdict

FOCUS_BANDS = ((0, 60, .80), (60, 120, .50), (120, 180, .30), (180, 300, .10))
FOCUS_MAX = 300
TASK_BASE = {'S': 3, 'M': 7, 'L': 12, 'XL': 18}
TASK_CAP = 40
QUICK_TASK_CAP = 3
TASK_FREE_BUDGET = 90
TASK_BUDGET_PER_FOCUS_MIN = 1.5
TASK_TAPER = ((5, 1.0), (8, .5))
GOAL_BONUSES = (6, 4, 2)
QUALITY_XP = 6
QUALITY_DAILY_CAP = 2
QUALITY_WEEKLY_CAP = 6
RECURRING_DAILY_CAP = 180
STREAK_MILESTONES = {3:10, 7:20, 15:40, 30:75, 60:120, 120:200, 180:300}
ACHIEVEMENTS = {
    'focus_hours': [(10,20),(50,50),(100,100),(250,200),(500,350),(1000,600)],
    'paid_tasks': [(25,15),(100,40),(250,80),(500,150)],
    'quality_sessions': [(5,15),(25,50),(100,120)],
}
LEVEL_MAX = 50
SUMMIT_STEP = 5000

def floor(x: float) -> int: return math.floor(x + 1e-9)
def rnd(x: float) -> int: return math.floor(x + .5 + 1e-9)
def focus_curve(m: int) -> float:
    m = min(max(0, m), FOCUS_MAX)
    return sum(max(0, min(m, hi)-lo)*rate for lo,hi,rate in FOCUS_BANDS if m>lo)
def focus_delta(before: int, add: int) -> int:
    after=min(FOCUS_MAX,before+max(0,add))
    return floor(focus_curve(after))-floor(focus_curve(before))
def task_band(est: int) -> str:
    return 'quick' if est<10 else 'S' if est<25 else 'M' if est<50 else 'L' if est<90 else 'XL'
def task_xp(tasks: list[dict], focus_minutes: int) -> tuple[int,int]:
    total=idx=quick_used=paid=0
    budget=TASK_FREE_BUDGET+TASK_BUDGET_PER_FOCUS_MIN*focus_minutes
    for t in sorted(tasks,key=lambda x:x['completed_minute']):
        b=task_band(t['est'])
        if b=='quick':
            x=1 if quick_used<QUICK_TASK_CAP else 0
            quick_used+=1
        else:
            idx+=1
            x=TASK_BASE[b]
            scale=1 if budget>=t['est'] else max(0,budget/t['est'])
            budget=max(0,budget-t['est'])
            taper=1 if idx<=5 else .5 if idx<=8 else 0
            dwell=min(1,t['elapsed_minutes']/(.25*t['est'])) if t['est']>=10 else 1
            x=rnd(x*scale*dwell*taper)
        x=max(0,min(x,TASK_CAP-total))
        total+=x
        if x>0 and b!='quick': paid+=1
    return total,paid

def level_cost(level:int)->int:
    return 5*rnd((85+12*level**1.5)/5)
LEVEL_CUM={1:0}
for n in range(1,LEVEL_MAX): LEVEL_CUM[n+1]=LEVEL_CUM[n]+level_cost(n)
def level_of(xp:int)->int:
    level=1
    while level<LEVEL_MAX and xp>=LEVEL_CUM[level+1]: level+=1
    return level
def streak_bonus(cycle:int)->int:
    return 4 if cycle<5 else 6 if cycle<15 else 8
def close_streak_cycle(current:int,credited_minutes:int)->tuple[int,int,bool]:
    """Close exactly one anchored 48-hour window; return streak, XP, milestone flag."""
    if credited_minutes<20:return 0,0,False
    next_cycle=current+1
    if next_cycle in STREAK_MILESTONES:return next_cycle,STREAK_MILESTONES[next_cycle],True
    return next_cycle,streak_bonus(next_cycle),False
def is_quality_session(credited_minutes:int)->bool:
    return credited_minutes>=40

# Synthetic study patterns. Minutes are active server-credited minutes, not timer claims.
PROFILES={
 'light':dict(active=.72,mean=35,sd=9,task_create=.7,task_complete=.55,goal=.45,group=.05,peer_overlap=.8,high=.10),
 'normal':dict(active=.82,mean=90,sd=25,task_create=2.0,task_complete=.68,goal=.62,group=.18,peer_overlap=.8,high=.20),
 'high':dict(active=.94,mean=180,sd=45,task_create=4.0,task_complete=.78,goal=.70,group=.25,peer_overlap=.8,high=.25),
 'independent':dict(active=.82,mean=90,sd=25,task_create=2.0,task_complete=.68,goal=.62,group=0,peer_overlap=0,high=.20),
 'group_heavy':dict(active=.82,mean=90,sd=25,task_create=2.0,task_complete=.68,goal=.62,group=.72,peer_overlap=.8,high=.20),
 'limited_social':dict(active=.82,mean=90,sd=25,task_create=2.0,task_complete=.68,goal=.62,group=0,peer_overlap=0,high=.20),
 'efficient':dict(active=.82,mean=48,sd=8,task_create=1.5,task_complete=.72,goal=.82,group=.05,peer_overlap=.8,high=.20),
}
BAND_WEIGHTS=(('quick',.10),('S',.30),('M',.40),('L',.15),('XL',.05))
EST_RANGE={'quick':(3,9),'S':(10,24),'M':(25,49),'L':(50,89),'XL':(90,150)}

def poisson(lam:float,rng:random.Random)->int:
    limit=math.exp(-lam); k=0; p=1.0
    while True:
        p*=rng.random()
        if p<=limit:return k
        k+=1

def choose_band(rng):
    x=rng.random(); acc=0
    for b,w in BAND_WEIGHTS:
        acc+=w
        if x<=acc:return b
    return 'XL'

class Account:
    def __init__(self):
        self.total=0; self.recurring=0; self.credited=0; self.tasks_paid=0; self.quality_count=0
        self.ach=set(); self.category=defaultdict(float); self.week_quality=0
        self.task_queue=[]; self.streak=0; self.longest_streak=0; self.streak_anchor=None
        self.window_focus=0; self.window_days=0; self.week_focus=0
        self.history=[]

def add_reward(a:Account,day_total:list,category:str,points:int,recurring=True):
    if points<=0:return 0
    if recurring:
        points=min(points,max(0,RECURRING_DAILY_CAP-day_total[0]))
        day_total[0]+=points; a.recurring+=points
    if points:
        a.total+=points; a.category[category]+=points
    return points

def award_achievements(a:Account,metrics:dict,day_total:list):
    for category, thresholds in ACHIEVEMENTS.items():
        for threshold,points in thresholds:
            key=f'{category}:{threshold}'
            if key not in a.ach and metrics[category]>=threshold:
                a.ach.add(key); add_reward(a,day_total,'achievements',points,False)

def simulate_user(profile:str,days:int,seed:int):
    rng=random.Random(seed); p=PROFILES[profile]; a=Account(); daily=[]
    for d in range(days):
        day_total=[0]; focus_today=0; session_credits=[]; goal_n=0; quality_today=0
        # Sessions: each has a trusted server-credited active interval; no periodic user check-in.
        if rng.random()<p['active']:
            total=max(12,min(420,int(rng.gauss(p['mean'],p['sd']))))
            count=1 if total<55 else rng.choice((1,2,2,3))
            cuts=sorted(rng.random() for _ in range(count-1)); edges=[0]+cuts+[1]
            parts=[max(1,int((edges[i+1]-edges[i])*total)) for i in range(count)]
            for part in parts:
                if part<10:continue
                is_group=rng.random()<p['group']
                peer_overlap=is_group and rng.random()<p['peer_overlap'] and part>=15
                before=focus_today
                credit=min(part,FOCUS_MAX-focus_today)
                if credit<=0:continue
                focus_today+=credit; a.credited+=credit; a.week_focus+=credit
                add_reward(a,day_total,'focus',focus_delta(before,credit),True)
                session_credits.append((credit,is_group,peer_overlap))
                # Declared goal is set before the session; success is evaluated against its target.
                if goal_n<len(GOAL_BONUSES) and rng.random()<p['goal']:
                    targets=(25,45,60,90,120)
                    target=rng.choice(targets)
                    if credit>=max(15,.9*target):
                        add_reward(a,day_total,'session_goal',GOAL_BONUSES[goal_n],True);goal_n+=1
                # Same solo/group threshold avoids a structural social XP advantage.
                quality_ok=is_quality_session(credit)
                if quality_ok:
                    a.quality_count+=1
                    if quality_today<QUALITY_DAILY_CAP and a.week_quality<QUALITY_WEEKLY_CAP:
                        add_reward(a,day_total,'quality_session',QUALITY_XP,True)
                        quality_today+=1;a.week_quality+=1
        # Tasks can be created/completed on days without a study session.
        for _ in range(poisson(p['task_create'],rng)):
            b=choose_band(rng);lo,hi=EST_RANGE[b]
            a.task_queue.append(dict(est=rng.randint(lo,hi),created_day=d,
                                     due_day=d+rng.randint(1,4),completed_minute=0,elapsed_minutes=0))
        completed=[];remaining=[]
        # Work old tasks first; each completion is a distinct server-side status transition.
        for task in a.task_queue:
            age_days=d-task['created_day']
            if age_days>=0 and rng.random()<p['task_complete'] and len(completed)<4:
                task['completed_minute']=rng.randint(1,1439)
                task['elapsed_minutes']=max(1,age_days*1440+task['completed_minute'])
                completed.append(task)
            else: remaining.append(task)
        a.task_queue=remaining
        txp,paid=task_xp(completed,focus_today)
        add_reward(a,day_total,'tasks',txp,True);a.tasks_paid+=paid
        # 48-hour windows are anchored at first qualifying focus, not UTC calendar blocks.
        if focus_today>0 and a.streak_anchor is None:
            a.streak_anchor=d
        if a.streak_anchor is not None:
            a.window_focus+=focus_today
            a.window_days+=1
            if a.window_days==2:
                a.streak,bonus,is_milestone=close_streak_cycle(a.streak,a.window_focus)
                if a.streak>0:
                    a.longest_streak=max(a.longest_streak,a.streak)
                    add_reward(a,day_total,'streak_milestone' if is_milestone else 'streak_cycle',bonus,not is_milestone)
                a.window_focus=0;a.window_days=0;a.streak_anchor=d+1
        if d%7==6:
            a.week_quality=0;a.week_focus=0
        metrics={'focus_hours':a.credited/60,'paid_tasks':a.tasks_paid,'quality_sessions':a.quality_count}
        award_achievements(a,metrics,day_total)
        daily.append({'day':d+1,'xp':a.total,'recurring_xp':a.recurring,'focus_min':focus_today,'daily_recurring':day_total[0]})
    return a,daily

def run_monte_carlo(users=300,days=180):
    result={}
    for profile in PROFILES:
        runs=[simulate_user(profile,days,100000+i) for i in range(users)]
        totals=sorted(a.total for a,_ in runs)
        levels=sorted(level_of(a.total) for a,_ in runs)
        hours=sum(a.credited for a,_ in runs)/users/60
        cat=defaultdict(float)
        for a,_ in runs:
            for k,v in a.category.items():cat[k]+=v/users
        result[profile]={
          'mean_xp':round(sum(totals)/users,1),'p10_xp':totals[int(.1*(users-1))],
          'p90_xp':totals[int(.9*(users-1))],'median_level':levels[users//2],
          'mean_credited_hours':round(hours,1),'mean_xp_per_hour':round((sum(totals)/users)/hours,1) if hours else 0,
          'mean_achievements':round(sum(len(a.ach) for a,_ in runs)/users,1),
          'category_mean_xp':{k:round(v,1) for k,v in cat.items()}
        }
    return result

def long_term_results(users=60,days=1800):
    targets=(5,10,20,30,40,50); out={}
    for profile in ('light','normal','high'):
        reached={level:[] for level in targets}
        for i in range(users):
            account,history=simulate_user(profile,days,900000+i)
            for level in targets:
                threshold=LEVEL_CUM[level]
                day=next((row['day'] for row in history if row['xp']>=threshold),None)
                if day is not None: reached[level].append(day)
        out[profile]={}
        for level,values in reached.items():
            values.sort()
            out[profile][str(level)]={
              'p10_days':values[int(.1*(len(values)-1))] if values else None,
              'median_days':values[len(values)//2] if values else None,
              'p90_days':values[int(.9*(len(values)-1))] if values else None,
              'reached_users':len(values),'sample_size':users}
    return out

if __name__=='__main__':
    results={str(h):run_monte_carlo(300,h) for h in (7,30,90,180)}
    results['long_term']=long_term_results()
    with open('xp_simulation_results.json','w') as f:json.dump(results,f,indent=2)
    print(json.dumps(results['180'],indent=2))
    print('LONG_TERM',json.dumps(results['long_term'],indent=2))