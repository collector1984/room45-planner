"""Run with: python -m unittest discover -s tests -p test_python.py"""
import importlib.util
import unittest
from pathlib import Path

spec=importlib.util.spec_from_file_location('room45',Path(__file__).resolve().parents[1]/'Room45_Python_v0.8.py')
room45=importlib.util.module_from_spec(spec)
spec.loader.exec_module(room45)

class Value:
    def __init__(self,value):self.value=value
    def get(self):return self.value
    def set(self,value):self.value=value

class LayoutTests(unittest.TestCase):
    def setUp(self):
        self.p=room45.Planner.__new__(room45.Planner)
        self.p.room_w=Value(12);self.p.room_d=Value(9);self.p.mode=Value('放置')
        self.p.selected=None;self.p.selected_arrow=None;self.p.holes=set()
        self.wall={'name':'牆面','label':'北牆','description':'灰色牆面','x':2,'y':2,'w':3,'d':.3,'h':2.5}
        self.door={'name':'門','label':'木門','description':'黃銅把手','x':3,'y':2,'w':1,'d':.3,'h':2.2}
        self.bed={'name':'床','label':'雙人床','description':'米白色床單','x':6,'y':3,'w':2,'d':2,'h':1}
        self.p.objects=[self.wall,self.door,self.bed]
        self.p.arrows=[{'x':4,'y':-1,'direction':'↑','label':'往走廊','description':'走廊入口'}]
    def test_layer_and_overlap(self):
        self.assertEqual([o['name'] for _,o in self.p.ordered_objects()],['牆面','門','床'])
        self.assertTrue(room45.allowed_overlap(self.wall,self.door))
        self.assertFalse(self.p.can_place({**self.bed,'x':2,'y':2}))
    def test_arrow_and_png_legend(self):
        self.assertTrue(self.p.valid_arrow(self.p.arrows[0]))
        image=self.p.export_image()
        self.assertEqual(image.width,room45.CW+430)
        self.assertGreaterEqual(image.height,room45.CH)

if __name__=='__main__':unittest.main()
