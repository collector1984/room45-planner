"""45° 房間配置器。Windows: py -m pip install pillow; py Room45_Python_v0.8.py"""
import json
import math
import re
from functools import lru_cache
from pathlib import Path
import tkinter as tk
from tkinter import ttk, colorchooser, filedialog, messagebox
from PIL import Image, ImageDraw, ImageFont, ImageTk

CW, CH = 1100, 720
S = 48
WALL_OPACITY = 102  # 40% of 255
A = math.sqrt(0.5)
ORIGIN = (CW // 2, 100)
COLORS = {"床": "#b58ab6", "桌": "#aa784f", "櫃": "#7298a9", "門": "#b69b63", "人物": "#6b9b86", "牆面": "#a7a7a7"}
DEFAULTS = {"床": (3, 2, 1), "桌": (2, 1, 1.3), "櫃": (2, 1, 2),
            "門": (1, .3, 2.2), "人物": (1, 1, 2.5), "牆面": (3, .3, 2.5)}
DIRECTIONS = {"↑": (0, -1), "→": (1, 0), "↓": (0, 1), "←": (-1, 0)}


@lru_cache(maxsize=4)
def ui_font(size=14):
    for filename in (r'C:\Windows\Fonts\msjh.ttc',r'C:\Windows\Fonts\msyh.ttc',
                     '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
                     '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'):
        if Path(filename).exists():return ImageFont.truetype(filename,size)
    return ImageFont.load_default()


def rgb(hexcolor):
    return tuple(bytes.fromhex(hexcolor.lstrip('#')))


def shade(c, amount):
    return tuple(max(0, min(255, round(v * amount))) for v in c)


def project(x, y, z=0):
    # A camera looking down at 45° after rotating 45° around the vertical axis.
    return (round(ORIGIN[0] + S * A * (x-y)),
            round(ORIGIN[1] + S * .5 * (x+y) - S * A * z))


def unproject(px, py):
    dx = (px-ORIGIN[0])/(S*A)
    dy = (py-ORIGIN[1])/(S*.5)
    return (dx+dy)/2, (dy-dx)/2


def draw_box(draw, item, selected=False, opacity=255, show_label=True):
    x,y,w,d,h = (float(item[k]) for k in ('x','y','w','d','h'))
    p0=project(x,y,0); p1=project(x+w,y,0); p2=project(x+w,y+d,0); p3=project(x,y+d,0)
    t0=project(x,y,h); t1=project(x+w,y,h); t2=project(x+w,y+d,h); t3=project(x,y+d,h)
    c=rgb(item.get('color', COLORS[item['name']]))
    line=(30, 80, 220) if selected else (65, 65, 70)
    def rgba(color, alpha): return (*color, alpha)
    outline=rgba(line,opacity)
    draw.polygon((p1,p2,t2,t1), fill=rgba(shade(c,.68),opacity), outline=outline, width=2)
    draw.polygon((p3,p2,t2,t3), fill=rgba(shade(c,.82),opacity), outline=outline, width=2)
    draw.polygon((t0,t1,t2,t3), fill=rgba(shade(c,1.12),opacity), outline=outline, width=2)
    if show_label: draw.text((t2[0]+3,t2[1]-20), item.get('label') or item['name'], fill=rgba((15,15,15),opacity),font=ui_font(14))


def overlapping(a, b):
    return (a['x'] < b['x']+b['w']-1e-8 and b['x'] < a['x']+a['w']-1e-8
            and a['y'] < b['y']+b['d']-1e-8 and b['y'] < a['y']+a['d']-1e-8)


def allowed_overlap(a, b):
    if {a['name'], b['name']} != {'門', '牆面'}:
        return False
    door = a if a['name']=='門' else b
    wall = b if a['name']=='門' else a
    return (door['x'] >= wall['x']-1e-8 and door['y'] >= wall['y']-1e-8
            and door['x']+door['w'] <= wall['x']+wall['w']+1e-8
            and door['y']+door['d'] <= wall['y']+wall['d']+1e-8)


def box_faces(item):
    x,y,w,d,h = (float(item[k]) for k in ('x','y','w','d','h'))
    p1=project(x+w,y); p2=project(x+w,y+d); p3=project(x,y+d)
    t0=project(x,y,h); t1=project(x+w,y,h)
    t2=project(x+w,y+d,h); t3=project(x,y+d,h)
    return ((p1,p2,t2,t1), (p3,p2,t2,t3), (t0,t1,t2,t3))


def inside_polygon(point, polygon):
    px,py=point
    # Include edges so a one-grid-wide character can be selected easily.
    for a,b in zip(polygon, polygon[1:]+polygon[:1]):
        ax,ay=a; bx,by=b
        cross=(px-ax)*(by-ay)-(py-ay)*(bx-ax)
        if abs(cross)<1e-7 and min(ax,bx)<=px<=max(ax,bx) and min(ay,by)<=py<=max(ay,by):
            return True
    odd=False
    for a,b in zip(polygon, polygon[1:]+polygon[:1]):
        ax,ay=a; bx,by=b
        if (ay>py)!=(by>py) and px<(bx-ax)*(py-ay)/(by-ay)+ax:
            odd=not odd
    return odd


class Planner:
    def __init__(self, root):
        self.root=root
        root.title('45° 房間方格配置器')
        self.objects=[]
        self.arrows=[]
        self.holes=set()
        self.selected=None
        self.selected_arrow=None
        self.arrow_direction=None
        self.mode=tk.StringVar(value='放置')
        self.room_w=tk.IntVar(value=12); self.room_d=tk.IntVar(value=9)
        self.name=tk.StringVar(value='床')
        self.w=tk.DoubleVar(value=3); self.d=tk.DoubleVar(value=2); self.h=tk.DoubleVar(value=1)
        self.status=tk.StringVar(value='選物件點地板放置；門點牆面；出口箭頭點地板外相鄰的地面。')
        controls=ttk.Frame(root,padding=6); controls.pack(fill='x')
        for label,var in [('房間寬（格）',self.room_w),('深（格）',self.room_d)]:
            ttk.Label(controls,text=label).pack(side='left')
            tk.Spinbox(controls,from_=2,to=24,width=4,textvariable=var,command=self.render).pack(side='left',padx=4)
        for label,var in [('寬',self.w),('深',self.d),('高',self.h)]:
            ttk.Label(controls,text=label).pack(side='left')
            tk.Spinbox(controls,from_=0.1,to=24,increment=0.1,width=5,textvariable=var,format='%.1f').pack(side='left',padx=2)
        for label,fn in [('放置',self.add),('刪除',self.delete),('存配置',self.save),('讀配置',self.load),('匯出 PNG',self.export)]:
            ttk.Button(controls,text=label,command=fn).pack(side='left',padx=2)
        palette=ttk.Frame(root,padding=(6,0,6,5)); palette.pack(fill='x')
        ttk.Label(palette,text='點選要新增的物件：').pack(side='left')
        self.new_color = tk.StringVar(value=COLORS[self.name.get()])
        self.palette_buttons={}
        for name,color in COLORS.items():
            button=tk.Button(palette,text=name,bg=color,width=6,command=lambda value=name:self.choose(value))
            button.pack(side='left',padx=3)
            self.palette_buttons[name]=button
        self.new_color_swatch = tk.Label(palette, width=3, bg=self.new_color.get(), relief='solid')
        self.new_color_swatch.pack(side='left', padx=(8, 2))
        ttk.Button(palette, text='新增物件顏色', command=self.choose_new_color).pack(side='left')
        exits=ttk.Frame(root,padding=(6,0,6,5)); exits.pack(fill='x')
        ttk.Label(exits,text='出口箭頭（選方向，再點地板外的地面）：').pack(side='left')
        self.arrow_buttons={}
        for direction in DIRECTIONS:
            button=tk.Button(exits,text=direction,width=3,command=lambda d=direction:self.choose_arrow(d))
            button.pack(side='left',padx=3)
            self.arrow_buttons[direction]=button
        modes=ttk.Frame(root,padding=(6,0,6,5));modes.pack(fill='x')
        for value in ('放置','選取／拖動','擦除地板','補回地板'):
            ttk.Radiobutton(modes,text=value,value=value,variable=self.mode,command=self.render).pack(side='left',padx=4)
        self.choose(self.name.get())
        ttk.Label(root,textvariable=self.status,foreground='#8b3b00').pack(fill='x',padx=8,pady=3)
        self.canvas=tk.Canvas(root,width=CW,height=CH,highlightthickness=0); self.canvas.pack()
        placed=ttk.Frame(root,padding=(8,3)); placed.pack(fill='x')
        ttk.Label(placed,text='已放置（選取後可更名）：').pack(side='left')
        self.object_list=tk.Listbox(placed,height=3,exportselection=False)
        self.object_list.pack(side='left',fill='x',expand=True)
        self.object_list.bind('<<ListboxSelect>>',self.select_from_list)
        naming=ttk.Frame(root,padding=(8,2));naming.pack(fill='x')
        ttk.Label(naming,text='顯示名稱：').pack(side='left')
        self.display_name=tk.StringVar()
        self.name_entry=ttk.Entry(naming,textvariable=self.display_name,width=26)
        self.name_entry.pack(side='left',padx=3)
        self.name_entry.bind('<Return>',lambda event:self.rename())
        ttk.Label(naming,text='物件說明：').pack(side='left',padx=(12,2))
        self.description=tk.StringVar()
        ttk.Entry(naming,textvariable=self.description,width=42).pack(side='left',padx=3)
        ttk.Button(naming,text='更新名稱與說明',command=self.rename).pack(side='left',padx=3)
        ttk.Button(naming, text='變更物件顏色', command=self.recolor).pack(side='left', padx=3)
        self.canvas.bind('<Button-1>',self.click)
        self.canvas.bind('<B1-Motion>',self.drag)
        self.canvas.bind('<ButtonRelease-1>',self.release)
        self.root.bind('<Delete>',lambda e:self.delete())
        self.dragging=False
        self.render()

    def dims(self):
        return max(2,min(24,self.room_w.get())),max(2,min(24,self.room_d.get()))

    def configure_projection(self):
        global S, ORIGIN
        rw,rd=self.dims()
        S=min(48,(CW-80)/(A*(rw+rd+4)),(CH-135)/(.5*(rw+rd+2)))
        ORIGIN=(CW/2+S*A*(rd-rw)/2,100)

    def has_floor(self,x,y):
        rw,rd=self.dims()
        return 0<=x<rw and 0<=y<rd and (x,y) not in self.holes

    def valid_arrow(self,arrow):
        x,y=arrow['x'],arrow['y']
        rw,rd=self.dims()
        dx,dy=DIRECTIONS[arrow['direction']]
        return (-1<=x<=rw and -1<=y<=rd and not self.has_floor(x,y)
                and self.has_floor(x-dx,y-dy))

    def can_place(self,item,ignore=None):
        for index,other in enumerate(self.objects):
            if index==ignore or not overlapping(item,other):continue
            if not allowed_overlap(item,other):return False
        if item['name']=='門':
            return any(wall['name']=='牆面' and allowed_overlap(item,wall)
                       for wall in self.objects if wall is not item)
        return True

    def choose(self,name):
        if name != self.name.get():
            self.new_color.set(COLORS[name])
            self.new_color_swatch.configure(bg=self.new_color.get())
        self.name.set(name)
        self.arrow_direction=None
        self.mode.set('放置')
        self.w.set(DEFAULTS[name][0]); self.d.set(DEFAULTS[name][1]); self.h.set(DEFAULTS[name][2])
        for value,button in self.palette_buttons.items():
            button.configure(relief='sunken' if value==name else 'raised',bd=3 if value==name else 1)
        for button in self.arrow_buttons.values():button.configure(relief='raised',bd=1)

    def choose_new_color(self):
        _, color = colorchooser.askcolor(self.new_color.get(), parent=self.root, title='新增物件顏色')
        if color:
            self.new_color.set(color)
            self.new_color_swatch.configure(bg=color)

    def recolor(self):
        if self.selected is None:
            self.status.set('請先選取要改色的物件。')
            return
        item = self.objects[self.selected]
        _, color = colorchooser.askcolor(
            item.get('color', COLORS[item['name']]), parent=self.root, title='變更物件顏色'
        )
        if color:
            item['color'] = color
            self.render()
            self.status.set(f"已更新「{item['label']}」的顏色。")

    def choose_arrow(self,direction):
        self.arrow_direction=direction
        self.mode.set('出口箭頭')
        for key,button in self.arrow_buttons.items():
            button.configure(relief='sunken' if key==direction else 'raised',bd=3 if key==direction else 1)
        self.status.set(f'已選 {direction}：點橘色候選格，或點它旁邊的地板；箭頭會放在地板外。')
        self.render()

    def sync_list(self):
        self.object_list.delete(0,tk.END)
        for i,obj in enumerate(self.objects):
            self.object_list.insert(tk.END,f"{i+1}. {obj.get('label') or obj['name']} [{obj['name']}]  ({obj['x']}, {obj['y']})  {obj['w']}×{obj['d']}×{obj['h']} 格")
        for i,arrow in enumerate(self.arrows):
            self.object_list.insert(tk.END,f"↗ {arrow.get('label') or '出口'} {arrow['direction']}  ({arrow['x']}, {arrow['y']})")
        if self.selected is not None and self.selected<len(self.objects):
            self.object_list.selection_set(self.selected)
            self.object_list.see(self.selected)
        elif self.selected_arrow is not None and self.selected_arrow<len(self.arrows):
            index=len(self.objects)+self.selected_arrow
            self.object_list.selection_set(index)
            self.object_list.see(index)

    def select_from_list(self,event):
        picked=self.object_list.curselection()
        if picked:
            self.select_index(picked[0])
            self.render()

    def select_index(self,index):
        self.selected=index if index<len(self.objects) else None
        self.selected_arrow=index-len(self.objects) if index>=len(self.objects) else None
        item=self.objects[self.selected] if self.selected is not None else self.arrows[self.selected_arrow]
        self.display_name.set(item.get('label') or (item['name'] if self.selected is not None else '出口'))
        self.description.set(item.get('description',''))

    def rename(self):
        label=self.display_name.get().strip()
        if self.selected is None and self.selected_arrow is None:
            self.status.set('請先從下方清單選取物件或出口箭頭。');return
        if not label or len(label)>30:
            self.status.set('名稱請輸入 1 至 30 個字。');return
        item=self.objects[self.selected] if self.selected is not None else self.arrows[self.selected_arrow]
        item['label']=label
        item['description']=self.description.get().strip()[:300]
        self.render()
        self.status.set(f'已更新「{label}」的名稱與說明。')

    def make_image(self,show_selection=True,exporting=False):
        self.configure_projection()
        if exporting:
            im = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
        else:
            im = Image.new('RGB', (CW, CH), (247, 246, 240))
        dr = ImageDraw.Draw(im)
        rw,rd=self.dims()
        for y in range(-1,rd+1):
            for x in range(-1,rw+1):
                corners=[project(x,y),project(x+1,y),project(x+1,y+1),project(x,y+1)]
                if self.has_floor(x,y):
                    dr.polygon(corners,fill=(235,228,208),outline=(174,168,155),width=1)
                elif not exporting:
                    candidate=(self.mode.get()=='出口箭頭' and self.arrow_direction in DIRECTIONS
                               and self.valid_arrow({'x':x,'y':y,'direction':self.arrow_direction}))
                    dr.polygon(corners,fill=(255,219,143) if candidate else (224,226,219),
                               outline=(186,107,30) if candidate else (205,207,200),width=2 if candidate else 1)
        walls=[(i,o) for i,o in self.ordered_objects() if o['name']=='牆面']
        if walls:
            overlay=Image.new('RGBA',(CW,CH),(0,0,0,0));od=ImageDraw.Draw(overlay)
            for index,obj in walls:draw_box(od,obj,show_selection and index==self.selected,opacity=WALL_OPACITY,show_label=not exporting)
            im = Image.alpha_composite(im.convert('RGBA'), overlay)
            if not exporting:
                im = im.convert('RGB')
            dr = ImageDraw.Draw(im)
        for index,obj in self.ordered_objects():
            if obj['name']!='牆面':draw_box(dr,obj,show_selection and index==self.selected,show_label=not exporting)
        for index,arrow in enumerate(self.arrows):
            self.draw_arrow(dr,arrow,show_selection and index==self.selected_arrow,show_label=not exporting)
        if not exporting:
            dr.text((12,12),f'45° 俯角 / 45° 水平轉角 | 房間 {rw} × {rd} 格 | 一格 = MV 邏輯 48 × 48 px',fill=(25,25,25),font=ui_font(14))
            dr.text((12,35),'此圖用於美術配置；MV 內建碰撞與方向鍵不會自動沿斜軸旋轉。',fill=(80,50,50),font=ui_font(14))
        return im

    def draw_arrow(self,draw,arrow,selected=False,show_label=True):
        x,y=arrow['x'],arrow['y']
        dx,dy=DIRECTIONS[arrow['direction']]
        middle=project(x+.5,y+.5)
        tip=project(x+.5+dx*.60,y+.5+dy*.60)
        tail=project(x+.5-dx*.55,y+.5-dy*.55)
        vx,vy=tip[0]-tail[0],tip[1]-tail[1]
        length=math.hypot(vx,vy) or 1
        px,py=-vy/length*17,vx/length*17
        head=[tip,(round(tip[0]-vx*.43+px),round(tip[1]-vy*.43+py)),
              (round(tip[0]-vx*.43-px),round(tip[1]-vy*.43-py))]
        color=(36,100,245) if selected else (225,68,29)
        draw.line([tail,tip],fill=(35,38,39),width=17)
        draw.polygon(head,fill=(35,38,39))
        draw.line([tail,tip],fill=color,width=11)
        draw.polygon(head,fill=color,outline=(35,38,39),width=3)
        if show_label:
            label=arrow.get('label') or '出口'
            box=draw.textbbox((middle[0]+10,middle[1]-35),label,font=ui_font(16))
            dr_box=(box[0]-4,box[1]-2,box[2]+4,box[3]+2)
            draw.rounded_rectangle(dr_box,radius=3,fill=(255,255,240),outline=(80,81,72))
            draw.text((middle[0]+10,middle[1]-35),label,fill=(20,30,30),font=ui_font(16))

    def ordered_objects(self):
        def key(pair):
            index,obj=pair
            layer=0 if obj['name']=='牆面' else 1
            return layer,obj['x']+obj['y']+obj['w']+obj['d'],index
        return sorted(enumerate(self.objects),key=key)

    def render(self):
        self.photo=ImageTk.PhotoImage(self.make_image())
        self.canvas.delete('frame')
        self.canvas.create_image(0,0,anchor='nw',image=self.photo,tags='frame')
        self.sync_list()

    def add(self,point=None,wall=None):
        rw,rd=self.dims()
        try: w=float(self.w.get()); d=float(self.d.get()); h=float(self.h.get())
        except (ValueError,tk.TclError): messagebox.showerror('尺寸錯誤','請輸入數字。'); return
        if (any(not math.isfinite(v) or v<.1 or abs(v*10-round(v*10))>1e-8 for v in (w,d,h))
                or w>rw or d>rd):
            messagebox.showerror('尺寸錯誤','請輸入大於零、至小數點後一位的尺寸；寬與深須放得進房間。'); return
        x,y=(point[0]-w/2,point[1]-d/2) if point else (rw/2-w/2,rd/2-d/2)
        if wall is not None:
            if w>wall['w']+1e-8 or d>wall['d']+1e-8:
                self.status.set('門的寬、深必須放得進這段牆面。');return
            x=max(wall['x'],min(wall['x']+wall['w']-w,x))
            y=max(wall['y'],min(wall['y']+wall['d']-d,y))
        x=max(0,min(round((rw-w)*10)/10,round(x*10)/10))
        y=max(0,min(round((rd-d)*10)/10,round(y*10)/10))
        item={'name':self.name.get(),'label':self.name.get(),'description':'','color':self.new_color.get(),'x':x,'y':y,'w':w,'d':d,'h':h}
        if not self.can_place(item):
            self.status.set('位置與其他物件重疊；門須完整疊在牆面，且不能與其他門重疊。');return
        self.objects.append(item)
        self.selected=len(self.objects)-1
        self.selected_arrow=None
        self.display_name.set(item['label'])
        self.description.set('')
        self.render()

    def add_arrow(self,x,y,direction):
        if direction not in DIRECTIONS:
            self.status.set('請先選擇箭頭方向。');return
        arrow={'x':x,'y':y,'direction':direction,'label':'出口','description':''}
        if not self.valid_arrow(arrow):
            self.status.set('箭頭須在地板外，且箭頭反方向要緊鄰一格地板。');return
        if any(a['x']==x and a['y']==y for a in self.arrows):
            self.status.set('此處已有出口箭頭。');return
        self.arrows.append(arrow)
        self.selected_arrow=len(self.arrows)-1;self.selected=None
        self.display_name.set(arrow['label'])
        self.description.set('')
        self.render()
        self.status.set(f'已放置 {direction} 出口；橘色格表示可放置的地面。')

    def hit_arrow(self,px,py):
        x,y=unproject(px,py)
        tx,ty=math.floor(x),math.floor(y)
        return next((i for i,a in enumerate(self.arrows) if a['x']==tx and a['y']==ty),None)

    def hit(self,px,py):
        # Hit the actual three visible faces, not only the horizontal top.
        for i,obj in reversed(self.ordered_objects()):
            if any(inside_polygon((px,py),face) for face in box_faces(obj)):
                return i
        return None

    def click(self,event):
        mode=self.mode.get()
        if mode=='出口箭頭':
            x,y=unproject(event.x,event.y)
            tx,ty=math.floor(x),math.floor(y)
            if self.has_floor(tx,ty):
                dx,dy=DIRECTIONS[self.arrow_direction]
                tx,ty=tx+dx,ty+dy
            self.add_arrow(tx,ty,self.arrow_direction)
            return
        if mode in ('擦除地板','補回地板'):
            x,y=unproject(event.x,event.y);tx,ty=math.floor(x),math.floor(y)
            rw,rd=self.dims()
            if 0<=tx<rw and 0<=ty<rd:
                if mode=='擦除地板':
                    for arrow in self.arrows:
                        dx,dy=DIRECTIONS[arrow['direction']]
                        if (arrow['x']-dx,arrow['y']-dy)==(tx,ty):
                            self.status.set('此格連著出口箭頭，請先刪除或移動出口。');return
                    self.holes.add((tx,ty))
                else:self.holes.discard((tx,ty))
                self.render()
                self.status.set(f'{mode}：第 {tx+1} 欄、第 {ty+1} 列')
            return
        if mode=='選取／拖動':
            arrow_index=self.hit_arrow(event.x,event.y)
            if arrow_index is not None:
                self.select_index(len(self.objects)+arrow_index)
                self.dragging=False
                self.render()
                return
        index=self.hit(event.x,event.y)
        if mode=='放置' and self.name.get()=='門' and index is not None and self.objects[index]['name']=='牆面':
            wall=self.objects[index]
            x,y=unproject(event.x,event.y+S*A*wall['h'])
            self.add((x,y),wall=wall)
            return
        if index is None:
            x,y=unproject(event.x,event.y)
            rw,rd=self.dims()
            if mode=='放置' and 0<=x<rw and 0<=y<rd and (math.floor(x),math.floor(y)) not in self.holes:
                self.add((x,y)); self.dragging=False
            return
        self.select_index(index)
        obj=self.objects[index]
        self.offset=(obj['x']-unproject(event.x,event.y+S*A*obj['h'])[0],obj['y']-unproject(event.x,event.y+S*A*obj['h'])[1])
        self.dragging=mode=='選取／拖動'
        self.render()

    def drag(self,event):
        if not self.dragging or self.selected is None:return
        obj=self.objects[self.selected]; rw,rd=self.dims()
        x,y=unproject(event.x,event.y+S*A*obj['h'])
        old_x,old_y=obj['x'],obj['y']
        obj['x']=max(0,min(round((rw-obj['w'])*10)/10,round((x+self.offset[0])*10)/10))
        obj['y']=max(0,min(round((rd-obj['d'])*10)/10,round((y+self.offset[1])*10)/10))
        if not self.can_place(obj,ignore=self.selected):
            obj['x'],obj['y']=old_x,old_y
            self.status.set('該位置與其他物件重疊，已保留原位置。')
        self.render()

    def release(self,event): self.dragging=False
    def delete(self):
        if self.selected is not None:
            obj=self.objects[self.selected]
            if obj['name']=='牆面' and any(o['name']=='門' and allowed_overlap(o,obj) for o in self.objects):
                self.status.set('這段牆上還有門，請先刪除門。');return
            del self.objects[self.selected]; self.selected=None; self.display_name.set('');self.description.set('');self.render()
        elif self.selected_arrow is not None:
            del self.arrows[self.selected_arrow];self.selected_arrow=None;self.display_name.set('');self.description.set('');self.render()

    def save(self):
        rw,rd=self.dims()
        if (any(o['x']+o['w']>rw+1e-8 or o['y']+o['d']>rd+1e-8 for o in self.objects)
                or any(not self.valid_arrow(arrow) for arrow in self.arrows)):
            self.status.set('房間尺寸變更後，有物件或出口超出範圍；請調整後再存檔。');return
        path=filedialog.asksaveasfilename(defaultextension='.json',filetypes=[('JSON','*.json')])
        if path:
            with open(path,'w',encoding='utf-8') as f:
                json.dump({'room':[rw,rd],'objects':self.objects,
                           'holes':[f'{x},{y}' for x,y in sorted(self.holes)],
                           'arrows':self.arrows},f,ensure_ascii=False,indent=2)
            self.status.set('已存配置：'+path)

    def load(self):
        path=filedialog.askopenfilename(filetypes=[('JSON','*.json')])
        if not path:return
        try:
            with open(path,encoding='utf-8') as f:state=json.load(f)
            rw,rd=state['room']; objects=state['objects'];holes=state.get('holes',[])
            arrows=state.get('arrows',[])
            if not (isinstance(rw,int) and not isinstance(rw,bool) and isinstance(rd,int) and not isinstance(rd,bool) and 2<=rw<=24 and 2<=rd<=24 and isinstance(objects,list) and len(objects)<=500):raise ValueError('無效的房間大小')
            if not isinstance(holes,list) or len(holes)>rw*rd:raise ValueError('無效的地板資料')
            parsed_holes=set()
            for key in holes:
                if not isinstance(key,str) or not key.count(',')==1:raise ValueError('無效的地板資料')
                parts=key.split(',')
                if any(not part.isdecimal() for part in parts):raise ValueError('無效的地板資料')
                x,y=map(int,parts)
                if not (0<=x<rw and 0<=y<rd):raise ValueError('地板超出房間')
                parsed_holes.add((x,y))
            for o in objects:
                if not isinstance(o,dict):raise ValueError('無效的物件資料')
                if o.get('name')=='方塊':o['name']='牆面'
                if o['name'] not in COLORS or any(not isinstance(o[k],(int,float)) or isinstance(o[k],bool) or not math.isfinite(o[k]) for k in ('x','y','w','d','h')):raise ValueError('無效的物件資料')
                if o['w']<=0 or o['d']<=0 or o['h']<=0 or o['x']<0 or o['y']<0 or o['x']+o['w']>rw or o['y']+o['d']>rd:raise ValueError('物件超出房間')
                if 'label' not in o or o['label']=='方塊':o['label']=o['name']
                if not isinstance(o['label'],str) or not 1<=len(o['label'].strip())<=30:raise ValueError('無效的顯示名稱')
                if not isinstance(o.get('description',''),str):raise ValueError('無效的物件說明')
                o['description']=o.get('description','')[:300]
                color = o.get('color', COLORS[o['name']])
                if not isinstance(color, str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', color):
                    raise ValueError('無效的物件顏色')
                o['color'] = color
            for i,item in enumerate(objects):
                for other in objects[:i]:
                    if overlapping(item,other) and not allowed_overlap(item,other):
                        raise ValueError('舊配置包含重疊物件；請先在舊版調整後再匯入')
                if item['name']=='門' and not any(wall['name']=='牆面' and allowed_overlap(item,wall) for wall in objects):
                    raise ValueError('門必須完整疊在牆面上')
            if not isinstance(arrows,list) or len(arrows)>rw*rd+2*(rw+rd)+4:raise ValueError('無效的出口資料')
            seen=set()
            def floor(x,y):return 0<=x<rw and 0<=y<rd and (x,y) not in parsed_holes
            for arrow in arrows:
                if not isinstance(arrow,dict) or arrow.get('direction') not in DIRECTIONS:
                    raise ValueError('無效的箭頭方向')
                x,y=arrow.get('x'),arrow.get('y')
                if (not isinstance(x,int) or isinstance(x,bool) or not isinstance(y,int) or isinstance(y,bool)
                        or not (-1<=x<=rw and -1<=y<=rd) or floor(x,y) or (x,y) in seen):
                    raise ValueError('箭頭位置無效或重複')
                dx,dy=DIRECTIONS[arrow['direction']]
                if not floor(x-dx,y-dy):raise ValueError('箭頭沒有緊鄰可走地板')
                label=arrow.get('label','出口')
                if not isinstance(label,str) or not 1<=len(label.strip())<=30:raise ValueError('箭頭名稱無效')
                if not isinstance(arrow.get('description',''),str):raise ValueError('箭頭說明無效')
                arrow['label']=label;arrow['description']=arrow.get('description','')[:300];seen.add((x,y))
            self.room_w.set(rw);self.room_d.set(rd)
            self.objects=objects;self.holes=parsed_holes;self.arrows=arrows
            self.selected=None;self.selected_arrow=None;self.display_name.set('');self.description.set('');self.render()
        except (OSError,ValueError,KeyError,TypeError) as exc:messagebox.showerror('讀取失敗',str(exc))

    def export(self):
        path=filedialog.asksaveasfilename(defaultextension='.png',filetypes=[('PNG','*.png')])
        if path:self.make_image(False,exporting=True).save(path);self.status.set('已匯出 A1111 用 PNG：'+path)

    def export_image(self):
        """Put a readable object inventory at the left of the map."""
        sidebar=430
        font=ui_font(18);small=ui_font(15)
        measure=ImageDraw.Draw(Image.new('RGB',(1,1)))
        def wrap(value,face):
            rows=[]
            for paragraph in value.splitlines() or ['']:
                row=''
                for char in paragraph:
                    if measure.textlength(row+char,font=face)>sidebar-38 and row:
                        rows.append(row);row=char
                    else:row+=char
                rows.append(row)
            return rows
        records=[]
        for i,item in enumerate(self.objects,1):
            records.append((f"{i}. {item.get('label') or item['name']}［{item['name']}］",
                            f"位置 ({item['x']}, {item['y']})　尺寸 {item['w']} × {item['d']} × {item['h']} 格",
                            item.get('description','')))
        for i,item in enumerate(self.arrows,1):
            records.append((f"出口 {i}. {item.get('label') or '出口'} {item['direction']}",
                            f"地板外格位 ({item['x']}, {item['y']})",item.get('description','')))
        lines=[]
        for title,detail,note in records:
            lines.extend((row,font,27) for row in wrap(title,font))
            lines.extend((row,small,23) for row in wrap(detail,small))
            if note:
                lines.extend((row,small,22) for row in wrap(note,small))
            lines.append(('',small,14))
        height=max(CH,105+sum(line[2] for line in lines)+25)
        image=Image.new('RGB',(sidebar+CW,height),(250,249,245))
        image.paste(self.make_image(False),(sidebar,0))
        draw=ImageDraw.Draw(image)
        draw.rectangle((sidebar-2,0,sidebar,height),fill=(123,123,116))
        draw.text((18,15),'房間配置與物件說明',font=ui_font(21),fill=(24,30,33))
        draw.text((18,50),'45° 俯角 / 45° 水平轉角｜A1111 製圖參考',font=small,fill=(68,73,75))
        y=95
        for value,face,spacing in lines:
            draw.text((18,y),value,font=face,fill=(34,40,43))
            y+=spacing
        return image

if __name__=='__main__':
    root=tk.Tk();Planner(root);root.mainloop()
