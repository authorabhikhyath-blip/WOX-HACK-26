const pptxgen = require('pptxgenjs');
const React = require('react'); const RDS = require('react-dom/server'); const sharp = require('sharp');
const fa = require('react-icons/fa');
const { applyTheme } = require(process.env.SKILL + '/scripts/apply_theme.js');
const SS = '/home/user/WOX-HACK-26/docs/screenshots/'; const V3 = SS + 'v3/';
const THEME = { name:'Severance', headFontFace:'Cambria', bodyFontFace:'Calibri',
 colors:{dk1:'0B0B0C',lt1:'F2F2F2',dk2:'1B1B1D',lt2:'9A9A9A',accent1:'B3202A',accent2:'6E6E73',accent3:'D8D8D8',accent4:'3A3A3E',accent5:'FFFFFF',accent6:'8A1A22',hlink:'D8D8D8',folHlink:'9A9A9A'}};
const pres = new pptxgen(); pres.layout='LAYOUT_WIDE'; pres.theme={headFontFace:'Cambria',bodyFontFace:'Calibri'}; pres.title='The Severance: NPCs that remember you';
const W=13.33, H=7.5, M=0.7, RED='B3202A';
pres.defineSlideMaster({title:'DARK', background:{color:'0B0B0C'}, slideNumber:{x:W-1.1,y:H-0.5,w:0.6,h:0.3,fontSize:10,color:'6E6E73',align:'right'}});
const seen=new Set(); const ALL=[];
const sl=(sec)=>{ if(!seen.has(sec)){seen.add(sec);pres.addSection({title:sec});} const s=pres.addSlide({masterName:'DARK',sectionTitle:sec}); ALL.push(s); return s; };
const tx=(s,t,o)=>s.addText(t,Object.assign({isTextBox:true,margin:0,fontFace:'Calibri',color:'F2F2F2',fontSize:16,valign:'top'},o));
const hook=(s,t,o)=>tx(s,t,Object.assign({fontFace:'Cambria',bold:true,fontSize:44},o));
const full=(s,f,tr=35)=>{ s.addImage({path:f,x:0,y:0,w:W,h:H,altText:'Game screenshot'}); s.addShape(pres.ShapeType.rect,{x:0,y:0,w:W,h:H,fill:{color:'000000',transparency:tr},line:{color:'000000',width:0}}); };
const pic=(s,f,x,y,w,alt)=>s.addImage({path:f,x,y,w,h:w*9/16,altText:alt||'Game screenshot'});
const icon=async(name,color='#FFFFFF')=>{ const svg=RDS.renderToStaticMarkup(React.createElement(fa[name],{color,size:256})); const b=await sharp(Buffer.from(svg)).png().toBuffer(); return 'image/png;base64,'+b.toString('base64'); };
const circ=(s,x,y,d,fill='1B1B1D')=>s.addShape(pres.ShapeType.ellipse,{x,y,w:d,h:d,fill:{color:fill},line:{color:'3A3A3E',width:0.75}});

(async()=>{
const I={}; for(const n of ['FaCheck','FaCommentDots','FaBrain','FaMicrophone','FaGlobe','FaShieldAlt','FaGamepad','FaBolt','FaSlidersH','FaLink','FaFeatherAlt','FaHeart']) I[n]=await icon(n);

// 1 HOOK
let s=sl('Hook'); full(s,SS+'02_prologue_rain_and_lanterns.jpg',8);
tx(s,'PS 9.11 · BEYOND SCRIPTED NPCS',{x:M,y:0.9,w:8,h:0.4,fontSize:14,color:'D8D8D8',charSpacing:5,bold:true});
hook(s,'What if the\nNPC remembered\nyou?',{x:M,y:1.7,w:8,h:3.4,fontSize:66});
tx(s,'The Severance. A black and white world where every character is a mind.',{x:M,y:5.6,w:7,h:0.8,fontSize:20,color:'D8D8D8'});
tx(s,'Plays in your browser. No install.',{x:M,y:6.6,w:6,h:0.4,fontSize:15,bold:true,color:RED});

// 2 PAIN
s=sl('Hook'); full(s,SS+'34_free_shaders_godrays_and_glitching_unmaking.jpg',40);
hook(s,'Every game NPC\nhas the same\nthree lines.',{x:M,y:1.3,w:7,h:3.2,fontSize:56});
tx(s,'Ask differently. Lie. Threaten. Come back tomorrow. Nothing changes.',{x:M,y:5.3,w:6.5,h:1,fontSize:22,color:'D8D8D8',italic:true});

// 3 SOLUTION
s=sl('Hook'); full(s,V3+'dialog_check.jpg',50);
hook(s,'Ours talk back.',{x:M,y:0.8,w:11,h:1,fontSize:50});
[['FaCommentDots','Understands','type it or say it'],['FaBolt','Decides','trust, mood, action'],['FaBrain','Remembers','every NPC shares memory']].forEach((a,i)=>{ const x=M+i*4.0; circ(s,x,1.9,0.9,'1B1B1D'); s.addImage({data:I[a[0]],x:x+0.22,y:2.12,w:0.46,h:0.46,altText:a[1]}); tx(s,a[1],{x:x+1.1,y:1.95,w:2.7,h:0.5,fontSize:24,bold:true,fontFace:'Cambria'}); tx(s,a[2],{x:x+1.1,y:2.5,w:2.7,h:0.4,fontSize:15,color:'D8D8D8'}); });

// 4 TRAITS CHECKLIST
s=sl('Proof'); hook(s,'The brief asked for 3 things. We ship all 3.',{x:M,y:0.6,w:W-2*M,h:1,fontSize:36});
[['Understands questions','Free-text and voice. Catches lies, ignores prompt tricks.','FaCommentDots'],['Responds dynamically','One JSON decision per reply: mood, trust, world action.','FaBolt'],['Holds a conversation','Shared memory. They quote what you did, later.','FaBrain']].forEach((a,i)=>{ const x=M+i*4.0; s.addShape(pres.ShapeType.rect,{x,y:1.9,w:3.75,h:4.2,fill:{color:'1B1B1D'},line:{color:'2A2A2E',width:0.75}}); circ(s,x+0.35,2.2,0.9,'0B0B0C'); s.addImage({data:I[a[2]],x:x+0.57,y:2.42,w:0.46,h:0.46,altText:a[0]}); circ(s,x+2.75,2.2,0.6,RED); s.addImage({data:I.FaCheck,x:x+2.89,y:2.34,w:0.32,h:0.32,altText:'done'}); tx(s,a[0],{x:x+0.35,y:3.5,w:3.1,h:0.9,fontSize:26,bold:true,fontFace:'Cambria'}); tx(s,a[1],{x:x+0.35,y:4.6,w:3.1,h:1.3,fontSize:16,color:'D8D8D8'}); });

// 5 WORDS MOVE THE WORLD
s=sl('Proof'); hook(s,'Say the wrong thing. Lose the bridge.',{x:M,y:0.6,w:W-2*M,h:1,fontSize:38});
pic(s,SS+'20_hold_the_lever_together.jpg',M,1.9,5.9,'Marrow holds the lever'); pic(s,SS+'21_bridge_extends.jpg',M+6.1,1.9,5.9,'Bridge extends');
s.addShape(pres.ShapeType.rightArrow,{x:M+5.95,y:3.5,w:0.3,h:0.3,fill:{color:RED},line:{color:RED,width:0}});
tx(s,'TRUST 60+ → bridge opens',{x:M,y:5.5,w:5.9,h:0.5,fontSize:22,bold:true,fontFace:'Cambria'}); tx(s,'TRUST under 30 → rope cut, harder route',{x:M+6.1,y:5.5,w:5.9,h:0.5,fontSize:22,bold:true,fontFace:'Cambria',color:'D8D8D8'});

// 6 STATS
s=sl('Proof'); hook(s,'By the numbers',{x:M,y:0.6,w:8,h:1,fontSize:40});
const stats=[['4','puzzles'],['3','endings'],['4','minds that remember'],['4','attack types'],['31','automated checks'],['2+','free AI models, hedged'],['0','API keys in the browser'],['60','second guided start']];
stats.forEach((a,i)=>{ const x=M+(i%4)*3.0, y=1.9+Math.floor(i/4)*2.4; tx(s,a[0],{x,y,w:2.8,h:1.3,fontSize:80,bold:true,fontFace:'Cambria',color:i%3===0?RED:'F2F2F2'}); tx(s,a[1],{x,y:y+1.45,w:2.7,h:0.7,fontSize:17,color:'D8D8D8'}); });

// 7 FEELS LIKE A GAME
s=sl('Product'); hook(s,'And it plays like a real game.',{x:M,y:0.6,w:W-2*M,h:1,fontSize:38});
[[V3+'c3_heavy_attack.jpg','Heavy hits'],[V3+'h2_hourglass_b.jpg','Trick puzzles'],[V3+'c5_sprint_stamina.jpg','Shared stamina']].forEach((a,i)=>{ const x=M+i*4.0,w=3.75; pic(s,a[0],x,1.9,w,a[1]); tx(s,a[1],{x,y:1.9+w*9/16+0.25,w,h:0.6,fontSize:24,bold:true,fontFace:'Cambria'}); });
tx(s,'Light, heavy, sprint lunge, plunge. Damage numbers. Real hit boxes.',{x:M,y:5.9,w:W-2*M,h:0.5,fontSize:17,color:'9A9A9A'});

// 8 EASY START
s=sl('Product'); hook(s,'Pick it up in 60 seconds.',{x:M,y:0.6,w:W-2*M,h:1,fontSize:38});
pic(s,V3+'ob2_controls_try.jpg',M,1.9,5.9,'Try the controls'); pic(s,V3+'ob4_comfort.jpg',M+6.1,1.9,5.9,'Comfort');
[['FaGamepad','Keyboard or controller'],['FaSlidersH','Comfort presets'],['FaHeart','Infinite retries']].forEach((a,i)=>{ const x=M+i*4.0; s.addImage({data:I[a[0]],x,y:5.65,w:0.4,h:0.4,altText:a[1]}); tx(s,a[1],{x:x+0.6,y:5.68,w:3.2,h:0.4,fontSize:19,bold:true}); });

// 9 BROWSER
s=sl('Browser'); hook(s,'One link. Zero installs.',{x:M,y:0.6,w:W-2*M,h:1,fontSize:42});
[['60 Hz','fixed physics, smooth on 144 Hz'],['630 KB','engine, loads fast'],['75%','render scale for weak laptops'],['F4','shows the exact hit boxes']].forEach((a,i)=>{ const x=M+i*3.05; tx(s,a[0],{x,y:1.9,w:2.9,h:1.1,fontSize:48,bold:true,fontFace:'Cambria'}); tx(s,a[1],{x,y:3.05,w:2.7,h:0.7,fontSize:16,color:'D8D8D8'}); });
['Sim','AI','View','UI','Proxy'].forEach((n,i)=>{ const x=M+i*2.45; s.addShape(pres.ShapeType.rect,{x,y:4.6,w:2.1,h:1.0,fill:{color:'1B1B1D'},line:{color:'2A2A2E',width:0.75}}); tx(s,n,{x:x+0.2,y:4.85,w:1.7,h:0.5,fontSize:22,bold:true,fontFace:'Cambria',color:i===4?RED:'F2F2F2'}); });
tx(s,'The simulation never touches the screen. Art and story drop in as files.',{x:M,y:5.95,w:W-2*M,h:0.5,fontSize:16,color:'9A9A9A'});

// 10 NEVER BREAKS
s=sl('Browser'); hook(s,'It never breaks on stage.',{x:M,y:0.6,w:W-2*M,h:1,fontSize:42});
[['FaGlobe','Cloud AI','free models race'],['FaShieldAlt','Rules guard','fixes weak answers'],['FaFeatherAlt','Offline brain','answers with no internet']].forEach((a,i)=>{ const x=M+0.4+i*4.0; circ(s,x,2.3,1.6,'1B1B1D'); s.addImage({data:I[a[0]],x:x+0.5,y:2.8,w:0.6,h:0.6,altText:a[1]}); tx(s,a[1],{x:x-0.4,y:4.1,w:2.4,h:0.5,fontSize:24,bold:true,fontFace:'Cambria',align:'center'}); tx(s,a[2],{x:x-0.4,y:4.65,w:2.4,h:0.5,fontSize:16,color:'D8D8D8',align:'center'}); if(i<2) s.addShape(pres.ShapeType.rightArrow,{x:x+2.3,y:2.95,w:0.5,h:0.35,fill:{color:RED},line:{color:RED,width:0}}); });
tx(s,'The player never sees an error.',{x:M,y:5.9,w:W-2*M,h:0.5,fontSize:20,italic:true,color:'D8D8D8'});

// 11 ROADMAP
s=sl('Close'); hook(s,'Where it goes next',{x:M,y:0.6,w:W-2*M,h:1,fontSize:40});
[['NOW','4 puzzles, 3 endings, combat, voice, live AI',RED],['NEXT','More NPCs, the artist\'s full art set, ally combat','F2F2F2'],['LATER','Saved relationships, a second level, mobile','9A9A9A']].forEach((a,i)=>{ const x=M+i*4.0; s.addShape(pres.ShapeType.ellipse,{x,y:2.3,w:0.35,h:0.35,fill:{color:a[2]},line:{color:a[2],width:0}}); if(i<2) s.addShape(pres.ShapeType.line,{x:x+0.45,y:2.475,w:3.5,h:0,line:{color:'3A3A3E',width:2}}); tx(s,a[0],{x,y:3.0,w:3.5,h:0.6,fontSize:30,bold:true,fontFace:'Cambria',color:a[2]}); tx(s,a[1],{x,y:3.7,w:3.4,h:1.4,fontSize:18,color:'D8D8D8'}); });

// 12 CLOSE
s=sl('Close'); full(s,SS+'34_free_shaders_godrays_and_glitching_unmaking.jpg',30);
hook(s,'NPCs that listen.',{x:M,y:2.2,w:9,h:1.2,fontSize:62}); hook(s,'A world that answers.',{x:M,y:3.4,w:9,h:1.2,fontSize:62,color:RED});
tx(s,'Play it now.',{x:M,y:5.2,w:6,h:0.6,fontSize:26,bold:true}); tx(s,'github.com/authorabhikhyath-blip/WOX-HACK-26',{x:M,y:5.9,w:8,h:0.4,fontSize:15,color:'D8D8D8'});

const notes=['Hook: ask the room. What if the NPC remembered you?','The pain everyone knows.','Our answer in three verbs.','Tick the three things the brief asked for.','Demo moment: trust changes the world.','Read the numbers, do not explain them.','It is a real game, not a chatbot.','Judges can start in 60 seconds.','Browser is the feature.','Failover: no error on stage.','Honest roadmap.','Close and invite them to play.'];
ALL.forEach((sd,i)=>{ if(notes[i]) sd.addNotes(notes[i]); });
await pres.writeFile({fileName:'The_Severance_Pitch_v3.pptx'}); await applyTheme('The_Severance_Pitch_v3.pptx',THEME); console.log('ok');
})();
