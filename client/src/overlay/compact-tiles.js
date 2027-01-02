'use strict';
// Model 3 layer 0 uses two tile names per word, high half first, and
// 8-bit pixels. Banks 28..2b are unused by the pinned selection screens.
// Install art in the renderer's tile RAM and restore it from the cabinet
// when the page changes. Never modify the ROM or the shared tile source.
(function(root){
  const base=0x2800, patterns=base*64, palette=0x100000+base*4, names=0xf8000;
  const glyphs={
    A:'0e11111f111111',B:'1e11111e11111e',C:'0f10101010100f',D:'1e11111111111e',
    E:'1f10101e10101f',F:'1f10101e101010',G:'0f10101711110f',H:'1111111f111111',
    I:'1f04040404041f',K:'11121418141211',L:'1010101010101f',M:'111b1515111111',
    N:'11191915131311',O:'0e11111111110e',P:'1e11111e101010',R:'1e11111e141211',
    S:'0f10100e01011e',T:'1f040404040404',U:'1111111111110e',W:'11111115151b11',
    '0':'0e11131519110e','1':'040c040404040e','2':'0e11010204081f',
    '4':'02060a121f0202','5':'1f10101e01011e','7':'1f010204080808','8':'0e11110e11110e',
    Y:'11110a04040404','3':'1e01010e01011e','6':'0e10101e11110e','9':'0e11110f01010e'
  };
  // Artwork is generated once, at the arcade's own pixel resolution.
  const colors=[null,0x080c14,0xf8f8f8,0xff2211,0xffbc26,0x08332a,0x005640,
    0x05775a,0x153048,0x29445c,0x94a8b4,0xced6dc,0x29303c,0x7a0010,0x061d17];
  for(let i=0;i<24;i++)colors.push((92+i*6)*0x010101);
  // BEGIN MINI CARD (tools/vehicle-lab/mini-card.js)
  const ink='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+-';
  const miniPalette=[
    0xffffff,0x070a0d,0xfc9a1b,0x63829f,0x9f242f,0xf39aa2,0x1e7141,0x928c36,
    0xfcfc92,0xabc2d6,0xebec2b,0x503016,0xb8777a,0x5dab61,0x65435a,0x9fc191,
    0x1d2e40,0xd36b13,0xdbe3c2,0xc1ac5d,0x395a7a,0x536d2d,0xea606d,0xac4d52,
    0x857067,0x8ea5b7,0xc39430,0x477e5c,0xffcc91,0xc8ddf1,0x899881,0xc49c9b,
    0x9a641f,0x3c4e46,0xc8c9a1,0x7a3929,0xebe555,0x5e6e7a,0x13502d,0x75693e,
    0x9d9361,0xa7aa25,0x0d2c1f,0xeaeaea,0x244565,0x7db671,0xc7bb7d,0x679279,
    0xb3b3b3,0x855353,0xad977f,0xed7984,0x3f2732,0x5c914a,0xf5b3b8,0x82b296,
    0x5b4e25,0xc9c9cb,0x3f9c66,0x64222e,0x4e5b5d,0xb7652c,0x304726,0x9b9e9c,
  ];
  const miniPhoto=[
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '.............................................................00000',
    '..................................................0000000000000000000000',
    '...........................................000000000000000000000000000000000',
    '.....................................000000000000000000000000000000000000000000',
    '.................................00000000000000000000000000000000000000000000000',
    '...............................000000000000000000000000000000000000000000000000HV',
    '...............................LMMV0000000000000000000000000000000000000HVMuBxCCC',
    '..............................rExCC6LTH00000000000000000000000000HVMuBxGGgggIIgGC',
    '..............................7iVV-YCC66LMH0000000000000000HM-BxxGGGgggIYBBBBYkgCC',
    '.............................CA--uVHH-BxxC6Ti00000000VMuBxGGGGgxGg3BkxIIIIIIIkkYGCE',
    '.............................gkpVMuuHuoHHMBYx6LTuLr+GGGgYIIIIIgIGGBIkxIkkIIIIIIIGCrQUU',
    '..........................6.gIkk3BpVVH--BsuMaGWr6CQgIIIIIkIIIIgIGGBIIxkIIkkkkIIIgCCQQQQQY',
    '.........................666Ikkk3kkkk3MMVsO8FCWr6GQIIIIIIIIIIIIIgGkIIgIkIIIIIIkkIGCgQQoBB',
    '.........................C6gIkk3kkkkkkkkBpMAU6W66GYIIIIkIeIIYIIIgGYIIgIIkkIIIIIIIGC..GQG',
    '..........................gIkkk3kkkkkkkkkkkkGWW66gIIIIkkYeIeeIIIgGxIIgIIIkkIIIIIIgCC',
    '..........................gIkkBkkkkkkkkkkkkICWr6CgIIIIIIexIeIIIIgGgIIIgIIIIkIIIIIgCC',
    '.........................GIkkkkkkkkkkkkkkkkx6W66GgIIIIIIeIIeIIIIIGgIIIgIIIIIIIgggGCC',
    '.........................xgggIggIkkkkkkkkkkGWW66GIIIIIIxeIxeIIIII1gIIIgIgggGGGGCCCCCC',
    '.....................CCC6rLuxgkkkkkkkkkkkkkCWr6CgkIIIIIIxIxxIIIIkGGgggGGGGCCCCCC66CCC',
    '..................lu-MHiiVMVMrCxggIIggIIkkI6W66CgI66xgIIIIIIIIgggGCGGCCCC6666CCCCCCCCx',
    '...............6Li0HVMvOvo6ruymOrCgIkkkkkkGWW66GIgC6CgIIIggGGGGGCCCCC6666CCCCCCCCCCCCY',
    '............6rV0HVMVmPPPS55-r6L--TMVuxIIkkGWr6CGgggCGgGGGGGCCCCC66CCCC+UCCCCCCCCCCCCCY',
    '........666RV0HT6TmSP5mPVuTfi000HHMffr6xxgCW66CGgGGGGGCCCCC66CCCCCCUw4ZZCCCC6r6666CCC+',
    '.......HB6J00fr6666LcvuTMH00ifd666666666666666CCCCCCC666CCCCCCCrLrCUwDl+CCC6WWWW66CCCg',
    '.......tMlHHLrrrr666rTH00ifdr66666666666666666CC666CCCCCCCCCCCxrLCCCCCCCCC6WWWW6G1GGGx',
    '......3ttHHHCLRWWrrTH00yRur66r6666666rrr666666CCCCYYoCCCCCCCCCCCCCxxCCCCCCWWWW6GGGG11G',
    '.......pVpVHMBop6Wi00iJWWrr666rrrrrrrr6666CCCCCCCucncCCCCCCCCCCCCCccvoCCC6WWW6GQxxQG1G',
    '.......pVM-pVHVLCLH0fdWW666Wrrrrrr66666CCCCCCCCCCucOvCCCCCCCCCCCCC-vvcrCCrrr6GGxooYxG1g',
    '.......-VMpM-MMtHVHyrLxr666WWrr666666CCCCCCCCCCCCuOcECCCCCCCCCCCC6ocnuCC6666CGgEx7bxG1G',
    '........-MMpMMpMMVHy-HHYr66WWr6666CCCCCCCCCCCCCCCuc44CCCCCCCCCCCCx--u6CC6666gGBDD7DUg1C',
    '.......2oVMpMMVpMMMHtHtHx66Wr66CCCCC6666CCCCCCCCCu4y4CCCCCCCCCCCC6rrCCCC6666GgED7q7Ux1G',
    '.......ZDVpMpMMpM-9V99tH-6666CCCC6rr666666CCCCCCCu4V4CCCCCCCCCCCCCCC++CC666CGY4DBqDUg1G',
    '......uY+VMMM9pMp9MV3p9tVCCCCCCC6WWWWr6CGGC6CCCCCu4n4+CCCCCCCCCCC6B+XCCC666CGYZqqqwxG1G',
    '.......xBYVVVMVMMMp-pp99VCCCCCC6WWWW6GGG111GCCCCCucnn+CCCCCCCCCCCCCCCCCC666CGYDD77QxG',
    '.......+YBBBVHMp9MVuB-pp-GGCCCCWWWWrGGGggG11GCCCCuvV4xCCCCCCCCCCCCCC66666C6C1gDDQDYg',
    '.......GxC+BBBMHVpMBCu--xGC6CC6rWW6GGQYxxQG11GCCCu44nLCCCCCCCCCC6666rkkxll6C1GxDYYg',
    '.....QQgxGGCCBLYMHVYCCU+C666C66666CGGxYooYgG1GGCCuyc-rCCCCCC6666rCluBIIgGGG111GQx+',
    '.....QQxGGggGCCYoYBCC72UC666C66666GGgODU7bYG11GCCx6CCCCC6666C+llElgggGG.......1GG',
    '.....QQxGGGGggGCCYBY+whbC666C6666CGguDDDwzUxG1GGCCCC666r6llll+C+gGG',
    '.......QQgGGGgggGCCBooxQ+CC6C6666GGYDU777qUxG1C6666xxlOOO+C+GGG',
    '........QQQQGGGgggGrC+YBYQC66666CGGEqwEEqzbYG1CC+cncz+oY+GG',
    '..........QQQgGG4QGYGGCC+C666666CGGBx7D7qqUxG1+lUNXQGGG',
    '............QQQgXX+YGGGCC66CCCC6CGgowqjqDbYgG1GGGGG',
    '..............QQQQxxG1GGC6CCCCC6CGGoDDq7wUYG.G',
    '................QQYGGGGGC6CCCCCCC1GYUDUQDYg',
    '.................GQQQgGCC6CCCCCCC11GYDUeYgG',
    '....................QQQQg+C++gQ+G11GGgxxQ+',
    '.......................QQQQQGGG....11QxQ',
    '',
    '',
    '',
    '',
    '',
  ];
  const miniVariants=[
    {colors:[0xffffff,0x070a0d,0xff414a,0x5b7a98,0xebec2b,0xdb9ea2,0x89181c,0xa99830,0xfcfc92,0x294059,0x8f4d62,0xbbd1e5,0xfc9a1b,0xbc511e,0x94a6b6,0xff8567,0xffcccd,0x615931,0x431e25,0xc07774,0xdb2128,0x595f67,0x8a8172,0xe46b39,0xbb4150,0xffcc91,0x162534,0xd4c9bb,0x95432f,0xb39891,0x69303e,0xe0e7eb,0xea606d,0xff8d92,0xebe555,0xb1232c,0xffacaf,0x9b9b55,0xecebbe,0x45403c,0x365776,0xb1bcc5,0xa86250,0x788ea4,0xbd9862,0xd36b13,0xdd8489,0x641619,0xdc3a44,0xfd2830,0xc27a50,0xff6a4f,0x6f445a,0x291117,0x6d7277,0x49455e,0x918d8e,0xdb5654,0x93784e,0xc15f60,0x5b4023,0x98676a,0xc83d2e,0x892a33],rows:["","","","","","","","","","","",".............................................................00000","..................................................0000000000000000000000","...........................................000000000000000000000000000000000",".....................................000000000000000000000000000000000000000000",".................................00000000000000000000000000000000000000000000000","...............................000000000000000000000000000000000000000000000000vr","...............................wAAg0000000000000000000000000000000000000vr5tmQ-kk","..............................GBu-kNwxg00000000000000000000000000vr5tmuiRiq999q6k","..............................7CrrUluzN2fA00000000000000000vrtZQ-Liqqq99ElllllEqzk",".............................uyeUUFvvUSD-zMxg00000000r5tZDRRqqq9Ri3EE999999T9llT6kI",".............................DEebFUmvUSvvelQsMwKKjZDRRqqT9999999Ri39E99EEE999999ikGDYh","..........................M.DTEE33eFvvUeSpUF4L22Nzi999999E999999qil999E99EEEEE99qz6qqqqDl",".........................N2oTEEE3EEEEHFFrpt87-22N6D9999999999999qiE99qElT9999EEE96ziqqmSl",".........................zkDTEE3EEEEEEEE3HFyYM22NiT9999E9Q9TT999qiT99999EE9999999ik..RDR","..........................uTEEE3EEEEEEEEEEEEi22Nki9999EETT9TT999qR9999999EE999999qzz","..........................DTEE3EEEEEEEEEEEE9-22Nzq999999TT9Q99999i999999999E99999qzz",".........................RTEEEEEEEEEEEEEEEE9M2MN69999999Q99Q99999iq999q99999999qqRzz",".........................-9q99999EEEEEEEEEEi22NNi9999999T9TT99999Ri999q99qqqRiL6zkkkk",".....................zkkMMVUT9EEEEEEEEEEEEE-22NkqE999999T9TT9999ERi9qq1RL66kkkkkkkkkz","..................MK5AggggAgAV-D9q99q999EE9+2NNz9T+M-9999999999qqi6L6zkkkkkNkkkzzzzz6u","...............+wg00gAxKxwNVK5wKouD9EEEEEEq22kNL9ukNkD999qqqRLL66zzkkkNkkkzzzzzzzzzz6Q","............kGr00gAAwwKxA55K2NwxxxArU999EEL22NkRqquzLqqRL66zzzzkkNzkkzzzzzzzzzzkkzzz6Q","........+NNPg00xNxwAwxwxgxxAg000gCAxxP+uDqz2MNkqqRiL66zzzzkNNkkkzz6zdzJdzzzz+22NNNkz6D",".......vZMf00x2222NwwxwxA000gxP2NNNNNNkNkN2MkNkz6zzzzkNNkkzzzzzojo6dddd+zzzM2222N+zzzD",".......bF+0vw22222222x000gxP2222NkkkMNN222NNkkzkkNkkkzzzzzzzzzoXjz6zzzzzzz+PPP2+i1RRLu","......3bvv00kwn2222x000AVmM222MMM22222222NNNNkzkzzooXzzzzzzzzzzzzzz+zzzzzz2222oqqqR11L",".......FbebvAXW5M2g00gf22M2M+M222222222NNNkzzz6zzjjXjzzzzzzzzzzzzzXttXzzzM222MiDDDDq1R",".......ebFeeFvgwkK00AP222MM222222222NNNkzzzzzz6zzjZttzzzzzzzzzzzzzt5tjXzz2222LqDSmlDR1i",".......UbFeFeFFvvg0rVXo2222222222NNNkkzzzzzzzzzzzjtjjzzzzzzzzzzzz+ZXGtzzkNNNzqDUTUDTq1R","........tFFeeFeeebvr5vvQ222222NNNkkzzzzzzzzzzz6zzKj6zzzzzzzzzzzzzzUtt+zzNNNNLqllSSlDD1z",".......cmbeeFeFeFeFvbvvvs2222NkkzzzkkNNNkzzzzz6zzKzrzzzzzzzzzzzzzzlXzzzzNNNNRqeSmUZQD16",".......dhFeFeFeeFeFbFFvvtNNNNkzzz+2222N2Nkkzzz6zzK6rszzzzzzzzzzzzz6zzzzzNNNkqlaSSeZQq1L","......UlirFFFFeFeFFbHeFbrzkkkkzzM22222k-LL6+zz6zzK6X6zzzzzzzzzzzzzZzzzzzkkNzqTGUeeSTq1R",".......QSlFbFebFFFeeeHFFb6zzkkzM2PP2MLR111RRzz6zzKjoozzzzzzzzzzzzz-zzzzkNkkzRTSSUUDTq",".......LGSSSFvFeFFbUZHeeUL6zkkz2222MiqqqqR11Rz6zzK5rzozzzzzzzzzzz6zkkNNNkkkz1qSSqSTq",".......qQz-SSlFvFeFSzteeD6kkkkM222MiqDhDDDq11L-zzKszXjzzzzzz6zzzkNNkoals+dkz1qTSlTq",".....qqquii--SSlFvbQkks-kNNkkk2222-qqDlUSlqq1R6zzK5jKXzz6zzkNNNNVksUS9TuiRqR11qDDD",".....qqTiiqqi--lSlSzkncYkkkkkNNNNkqqDellUDlq11Lzzozz6zzkNNNkk+d+OduDiiq.......1Rq",".....qqDiiqqqqi--lSTYdJYzkkkkNNN2-qqUSSSZQDDR1666zzkNN2Vk+dddz6LiRR",".......Dqiqqqqqqi--SSSDi-zkkkNNNNiqllTUUUUDDR16NNNNkk+IIIz6Liqq","........qqqqRqqqqqLXzulSlq6kkNNNkqqUUmUUt-DTR16kzjXjzzZQiqR","..........qqqiRq6iLlqi-zL-+NNNkNzqqSTUSmFUTDR16ddauiiqR","............qqqiLuuTqqq6kkkkkzkkzqqSSUeFSTlDR16iiqR","..............qqiiQDq1qLkkkkkzkkzRqmSleUSTTq.q","................qqlqRqqLkkkkkzkkz1qTlllDSTq",".................qDqqii6kkkkkzkkz11qlSTllqR","....................qqqqiL-LLiiuL11RqDTDDD",".......................qqqqqqRR....11DDD","","","","",""]},
    {colors:[0xffffff,0x070a0d,0x286afe,0xfc9a1b,0x6e6e6b,0xf39aa2,0x91b4ff,0x9a1321,0x0f2f7a,0xfcfc92,0x99a2a5,0xa88628,0x3f3e33,0xebec2b,0x4368af,0xccd0d0,0xea606d,0xac4d52,0x6591d7,0xc29b72,0x745f2e,0x395877,0x1545b2,0x681f4c,0x0f2143,0xa27082,0xd36b13,0x806db8,0xc6a0bd,0x938855,0xcfdfff,0xc7a440,0x488fff,0xffcc91,0xa0b9cc,0xecebbe,0x275fd1,0xaa4427,0x54445b,0x63829f,0x273e59,0xebe555,0x444399,0x645c8e,0xd56f8c,0xa775b2,0x8a97e5,0x4976db,0x865161,0x212121,0x7d92ba,0x999981,0x503016,0x722029,0xaec3ef,0x9a6136,0x38317c,0xa7aa25,0xeaeaea,0x1f4791,0xc49c9b,0xa193c2,0xe1b737,0xf5b3b8],rows:["","","","","","","","","","","",".............................................................00000","..................................................0000000000000000000000","...........................................000000000000000000000000000000000",".....................................000000000000000000000000000000000000000000",".................................00000000000000000000000000000000000000000000000","...............................000000000000000000000000000000000000000000000000Wf","...............................iSSu0000000000000000000000000000000000000WfyaDlXmm","..............................HtlXmAi6u00000000000000000000000000WfyaDloooNEEEo8m","..............................tzffalUmA2iSW0000000000000000WfaDlX8oNNNEElHl44llomm",".............................8FaaPfWWa4EXmA6u00000000fyaHEooNNoEooDllEEEEEEEElll8mP",".............................ElaffP4WP4Wfa4lXAiKiODEooNoCEEEEEEEooDElEElllEEEEEEomHcck","..........................2.ElllDHaffWPa4xPsd822AmNEEEEEElEEEEEENoHEEElEElllllEEomXNNNNcC",".........................A2AElllDllllOyyfxP9VX22A8cEEEEEEEEEEEEEoolEEEllEEEEElllE8mNNN444",".........................mmElllDllllllllHOyFcA22AoCEEEElECEECEEEoolEEEEEllEEEEEEEom..NcN","..........................EllllDllllllllllllo22AANEEEEllCCECCEEEooEEEEEEEllEEEEEEoXX","..........................ElllHllllllllllllEXw2AmNEEEEEECCECEEEEEoEEEEEEEEElEEEEEoXm",".........................olllllllllllllllllEAw2A8EEEEEEECEECEEEEEooEEEEEEEEEEEEooomm",".........................XENEEEEEllllllllllowwAAoEEEEEEECEECEEEEENoEEEoEEooNoo88mmmmm",".....................mmmeAiDCElllllllllllllXw2AmolEEEEEEEECCEEEElooEooNoE8XmmmmAAAmmm","..................eOySWuuSSuyeXEEoEEoEEEllEAw2AXEEAAXEEEEEEEEEEooo8o8XmmAAAAAmmmmXmmXE","...............eiW0WSSsYsrALOsIZe8EEllllllo2wAA8E8m2AEEEEooNoo888XXmAAAAAmmmXmmmmmmX8l","............AHf0WSSSggI5-55ZLALKKKSfPEEEllE22Amooo8X8Nooo88XmmmmAAmmmmUCmmmmmmmmmmmX8C","........A22LS00626I-g5g5fK66u000uWSyyLeUEom2AAmNNoo888XXmmAAAAmmmX8CBBqqmmmmm2222Amm8E",".......WHAK00622222wJ5KKS000uyiAA2222AAAA22AAAmX8XXmmAAAmmmmmmmeDe8MTM4lmmmAwww22mXmXc",".......usH0Ww222222226000uyiL2222AAAA2222222AAmmAAAmmmmmmmmmmmeDDX8mmmmmmmAwwwwAo1NNoE","......DSfW00miD22226000SiPA222AAA222222222AAAAmmmXeHpmmmmmmmmmmmXmXemmmmmmwwwwXNNNN11o",".......yfafWSDtyAwu00uKw2A2AAA2222222222AAmmmX8mmOphjXmmmmmmmmmmmmpYYpmmmAwwwAocCccN1N",".......afyaafWuimi00Siw22AA22222222222Ammmmmmm8mmOppYXmmmmmmmmmmmmaYYpDmm2222ENc4t4cN1E",".......afyayayyfWS0feDe2222w2222222AAmmmmmmmmmXmmOYppmmmmmmmmmmmmXphhPmmA222mNctCbQCN1o","........ayyayyaaafWfyWWl222ww222AAmmmmmmmmmmmm8mmOp77mmmmmmmmmmmmXPaOXmmA222EN4kkTkcc1X",".......3tfaayyfayayWfuuWG22w22AmmmmmAAAAmmmmmm8mmOBs7XmmmmmmmmmmmXlemmmmAAAAoctktbtCc18",".......bkfayayyayaffyyuWaAAAAmmmmm222222AAmmmm8mmO7fBXmmmmmmmmmmmm8XUXmmAAAmNCBk4vtCc1o","......PCcfyyyyayayyfOayufXmmAmmmAwwww2A8o88mmm8mmO7h7UmmmmmmmmmmmXDUnXmmAAAmNCBbvvkCN1N",".......l44fffyfyyyaaaOyyf8mXAAmAwwwwA8NN11NoXm8mmOjhhGmmmmmmmmmmmXXmmmmmAAAmNCTTbbcCN",".......Ee444fWyayyfPDOaya88mAmmwwwwLoNNNNN11NX8mmOYfBemmmmmmmmmmX8mmAAAAAmAXNN4TNkCN",".......NlX8444yWfay4XOaaE8mAAmA22wAoNcCCccN11oXmmOB7hOmmmmmm8XXmAAAAAellllAX1NC4CCN",".....NNcEooX8444aWflmmC8mAAAAA22228NNc4t4CNN1N8mmOYpaDmX8XmmAAAALmlP4EEEENNN11NcCc",".....NNCooNNoXX44C4Xmp3QmAAAAA222ANNcjkCbQ4N118mmeXX8XmmAAAAmXllPl8EoNN.......1NN",".....NNCooNNNNoXX44CETqQmAAAAA2228NN4kkkTkccN1888XmAAAALmelHll8EENN",".......cNNNNNNNNoXX444ccUXAAmAAAAoN4kctbbbQCN18AAAAGGGjjjl8EoNN","........NNNNNNNNNN8emEC4CN8AAAAAANNPbbttbRQCN18AXphpnX4CcNN","..........NNNNNNRcECNoXXEXA22AAAmNN4ctkb+bkCN18lCMCcNNN","............NNNNRRECNNN8mAAAmmmAmNN4Tbv+TQCcN18ENNN","..............NNQNlcN1NEmAAmmmmAmNNtkkvbkQCN.N","................NNCNNNNEmAAmmmmAm1NCkkkcTCN",".................NcNNNNXmAAmmmmAm1NNCkcCCNN","....................NNNNoE8EENNEE11NNcCccc",".......................NNNNNNNN....11ccc","","","","",""]},
    {colors:[0x1b1c21,0xd8effb,0xfc9a1b,0x63829f,0xa4323b,0xf39aa2,0xffff5a,0x959933,0xa0b9cc,0x4f5154,0xfcecaf,0xb67776,0xd6bb56,0x745f12,0xeee01a,0x64222e,0xabb785,0xbe6f1c,0xc4b518,0xea606d,0x73746c,0xd4c9bb,0x3d4523,0x23394e,0x476383,0xeec281,0x918d8e,0x9d5e50,0xc99544,0xbbd1e5,0xe6e145,0xc6a3a1,0x7a4638,0x947b15,0xae4718,0x787834,0x9a1321,0xffff30,0xc6a06f,0xffff8d,0x959a5a,0x99a4ac,0x304f6c,0xb69310,0xf5ab65,0xe8bc15,0xcecf30,0xfad263,0xdcdcdd,0xe2de9b,0x6f445a,0xed7984,0x5e5f2c,0x3f2732,0x070a0d,0xf5b3b8,0xdda486,0xd79d22,0x573941,0x503016,0xad977f,0xb3b3b3,0x728855,0x996d6a],rows:["","","","","","","","","","","",".............................................................00000","..................................................0000000000000000000000","...........................................000000000000000000000000000000000",".....................................000000000000000000000000000000000000000000",".................................00000000000000000000000000000000000000000000000","...............................0000000000000000000000000000000000000000000000000m","...............................izzQ000000000000000000000000000000000000000mmmmxJJ","..............................7EQ7Keixm0000000000000000000000000000mmmmmmmRnnGnxJ","..............................7alMq9zieeizm00000000000000000mmmmxdm000nnGooooooRJJ",".............................zuFqqZMMqkQ7ie7m000000000mmmmmm000nmm3oGnnnGGGGGoo9xJc",".............................9oFtZqkMqkMMZk+7ii7zddm0m009nnnnnnnmm3GonnGGGGGGGGGmJERQQ","..........................e.Q9GG3oFtMMqFkNqZeQBBeJRnGnnnGGnnnnnn0moGG9GGGGGGGGGG0JHRRR0R9",".........................eBK9GGo3GGGo38ZlpYD77BBexWnnnnnnGnnnnnn0moGGnGo99nnGGGGnxJmR0kkk",".........................iJ9GGG3oGGGGGoooF8umuBBeQ9nnnnGGOnG9GGGnXGGGnGGGGGG99nnGmJ..0R0","..........................Q9GGo3oGGGGGGGGooomBBeeRGGnnGG99n99nGnnmnGGnnGGGGGGGGGn0ii","..........................9GGGooooooooGGGGGn7BBeiRnGnnnn99nOGnnnnXnnGnnGGGGGGGGGGnHi",".........................m9GGGoGGoooooooGGGnKBeexnnGnnnnOnnOnnnnnmnnnnnnnGGnnnnnnmJJ",".........................7n0nnnnnGGoooooooomBBeemGnGnnnn9n99nnnnn0mnnnnnnnn00XxHiJJeJ",".....................iJeeiimnnGGGGGGGGooooGzBBeenonGnnnn9n99nnnnG0mnnn0mdxHJJJeeeeeJi","..................i7ddmmmQzEEcz9nRnnnnnnooniBBeHn9KK7nnnnnnnnnnn0QHdxiJJeeeeeeJJiiiiHz","...............iHQ0RzCpUpIeuplPpcz9nGGGGGo0BBeednzeBemnnnnn0mQdxHHHeeeeeeJJiiiiiiiiiHz","............KzQ0RzCajPPPT55pBeuc77dRRnnGGGQBBee0nRzHd00mdxxHiiiJeeiJJJHHiiiiiiJJJJiiH9","........iBBez0R7BDPTP5jPaLczm000mQz7HKizQn7BeeJ000XdxxHiiieeeeJJiiHHyyhhiiiiJBBBBeJiHm",".......MEeK007BBBBB6I5LKzR00Q7KBBBBBBeeeeBBeJeJHHHiiieeeeJJiiiVcccHhhHViiiieBBBBBKiiVm",".......tZi00KBBBBBBBB7R00Q7eBBBBBKKKeBBBBBBBeeiJeeeeJJiiiiiiiiscCiHiiiiiiiJ666BKmS00dz","......3tMMq0JLuBBBB7R00zKYKBBBKKeBBBBBBBBBBeeeiJJissCViiiiiiiiiiViVVViiiiJBBBBi00000Sd",".......8MFMMacENBBQ00QKBBKBKKKBBBBBBBBBBBeeJiiHiiCbrbViiiiiiiiiiiibYvCViieBBBeRR9WR0S0",".......Ft8FFtMaLJx007BBBBeKBBBBBBBBBBBeeJiiiiiHiiCbYvViiiiiiiiiiiivvvbciJBBBBQ0nkk9n0SQ",".......qMZFZFZZMMg0QKc7BBBBBBBBBBBBBeJJiiiiiiiHiiCYbCiiiiiiiiiiiiV-brYVieBBBi0nknn090SX","........ZZ8FZZFZZMMgN1M+BBBBBBBBBeJJiiiiiiiiiiHiipbAAiiiiiiiiiiiiVqFgViieBBBQ0knRnRRnSH",".......2-tZF8ZtFZZZMt11M7BBBBBeJJiiJeeBeJJiiiiHiip4l4Viiiiiiiiiiii+ciiiieeeeRRkR9WQQnSx",".......hwtF8FZZFZF8t8811FeBeeeJJiJBBBBBBeeJiiiHiipAl4ViiiiiiiiiiiiHVhViieeeJ09wWk9QWRSd","......q9mM8ZZ8FZF8ZMqF8tlHeJeeJJeBBBBBJxddHJiiHiipArAViiiiiiiiiiiVEhyViJeeei09wn99R90Sm",".......zk9lMtZtZZZFFFq8tMxiHeeJeB66Bed00SS0XHiHiipbr4ViiiiiiiiiiiVHiiiJeeeei09nn9RR90",".......dEkkkZM8F8ZtqYqF8qdxJeeJBBBBKm00000S0XHHiipvl4KiiiiiiiiiiHHJeeBBeeJei009n0R90",".......0zixkkkZMtFZkVgFFWxJeeeeBBBem0R99mR0SSdHiip44bciiiiiiHHHieBBecEk7VVeiS09999R",".....RRnQmmxxkk9Z1tkJexxJeeeeeBBBBx00R9kk900S0xiipvbpciHHHiieBBeuJ7qkG9QQR00SS0R9m",".....RR9mm00mHxkk9kHJ22XJeeeeeBBBe00nk9nn0900SxiiKVHHiiJeBeeeJiVcVzmmR0.......S00",".....0R9mm0000mHxkk9QhhXieeeeeBBBx00knnnWRR90SxxHHieBBBuJJiiVVxdm00",".......RRR000000mHxkkkWmxieeeeeBem099n9RRn090SHeBBeVVJCCCHxdm00","........0RR0000000dciQ9k90xeeeeee00knR99Wf090SxeVbrbyH-km00","..........0RRm00ARd90QxHQ7KBBeeei00kn99n9nR90SxVVrwXm00","............RRRmffd9000xeeeeJJJei00knn99n09n00xQR00","..............0RR0zn0S0deeeeJJJei00knn99RR90.0","................RR9RR00deeeeJJJei009nRR0R90",".................0RRRmmHeeeeJiJeiS0099R99R0","....................0RRRmdxdQmRQdSS00n9nRm",".......................0RRR0000....SSRmR","","","","",""]},
    {colors:[0x19673a,0xffffff,0xfc9a1b,0x949ea8,0x9a1321,0xffcc91,0x957f3b,0x070a0d,0xec6977,0x546b80,0xbbd1e5,0xebec2b,0x573f19,0xc6a175,0xd36b13,0x6ea577,0x424057,0xfad2d6,0xb26268,0xc9baac,0x51894c,0x79494b,0x28292c,0xf39aa2,0xc7a440,0xaa4427,0xfcfc92,0x8e7c79,0xdbe8bc,0xa4c495,0xa0b9cc,0x722029,0xebe555,0xd8effb,0xa7aa25,0x63829f,0x816523,0xbf7d3b,0x736c61,0x345575,0xac975a,0xeeb579,0x367052,0x574e3b,0xb98283,0xa7a386,0xc49c9b,0xb6d2c2,0x7faf93,0xcbbd88,0xe6c0c1,0x555b5f,0xf5f2e0,0xe1b737,0x24374c,0xdbdcdc,0xef818c,0x53966f,0x355341,0xb76a23,0x8d8858,0xac4d52,0xacb0b1,0x888d92],rows:["","","","","","","","","","","",".............................................................00000","..................................................0000000000000000000000","...........................................000000000000000000000000000000000",".....................................000000000000000000000000000000000000000000",".................................00000000000000000000000000000000000000000000000","...............................0000000000000000000000000000000000000000000000000G","...............................LMMV000000000000000000000000000000000000000GWWW-sT","..............................JEC3T1LMk0000000000000000000000000000GWWWWmgmSSSS-s","..............................ysLT-Pr+QQLfG00000000000000000GGWWrCgmmmSgD9999P9msT",".............................rw33-LTT-CP-+TtV000000000GWWWWWmmmSmgz9DSggggggg9Pg-TN",".............................g93aL-rT-rTT+CC3LLMMfCWmSmmggSSSSSgSg9g9SSDDDDggggggT+mHH","..........................Q.PDDDz93LTQ-3C5-jbP111smSSSSSDDSSSSSSmg9gDgDSDDDDDDDgmsJmmmmWP",".........................11LDDDDzDDDD-u+L5Jqy3111-gSSSSSSgSSSSSSmgDSSSD9DggSDDDDS-sWmmrCC",".........................jTPDDDz9DDDDDDD93uwHT111PgSSSSDglSggSgSSPgSSSSgDDgDDgggggT..mmm","..........................CDDDDzDDDDDDDDDDDDg11QQmgSSSDDggSggSSSSWgSSSSSgDDgSSgDgmjj","..........................gDDD99D99DDDDDDDDS-111LmgSSSSSggSlgSSSSPSSSSSSSSDDDSSSSSjj",".........................SDDDDDDDDD9999DDDDST1Q1-SSSSSSSlgglSSSSSgmSSSSSSSSSSSSSmSss",".........................-SmSSSSSDDDD99999DS11Q1PSSSSSSggSggSSSSSmgSSSmSSSSmmPrJjTQQT",".....................LTTTT+WSSDDDDDDDDDD99D-11QQSDSSSSSggSggSSSSDmPSSm7WC-+TTQQQQQQTj","..................stffkkkVMM+L-PSSSgSSSSDDS+111+SDTT3SSSSSggSSSmmPJC-jTQQQQQQTTTjjjj+C","...............s+V0GM+OnOOQTOOUOLCggDDDDDDm11Q1CSrQ1QgSSSSSmSPr-+j+QQQ1QTTsjjjjjjjjj+C","............TrVGGMjQ88UUOnnO11QL+tfGWSSDDDP11QQmSSr+rmmWC--jjjjTQ1jTTjKdjjjjjjsTTOjj+C","........j11Qf0Gt11UO8n8UQQLMV000GkfMtsjrPS+1QQQmmmPr--jjjLQQ1QTTjjJdXpXXjjjjT11111Tj+g",".......T-QsGGt111111nnhLMG00Vts111111QTQT11TT1Qj+jjjTQ1QQTOjjjOsLjJEBEdNjjjT11111Tjjjg",".......a+N0GL11111111tG00VtQ11111TTTT1111111QQjTQ1QQTOjjjjjjjjjLjjJjjjjjjjT1111Tg777PC","......zaTQM0QTs1111LG00MsJT111TTT111111111111QjTOjjKKjjjjjjjjjjjjj+jjjjjjO1111jmmm777C",".......uT3TTQjYTQ1V00Vs11T1TTT11111111111QQOjjJjjjiiIjjjjjjjjjjjjjiIKKjjjQ111TmmHWWm7m",".......3au3+LTQQTM00tQ111QT111111111111QsjjjjjJjjjiIKjjjjjjjjjjjjjjKKIOjs1111CmSCYPS77P",".......-T++u3++TQL0ksj+1111111111111QTOjjjjjjjjjjjJIKjjjjjjjjjjjjjriZJjjT111LmmEH6mgm7W","........++u3++3++TT+TxTr111111111QTOjjjjjjjjjjJjjOI4pjjjjjjjjjjjjjJ++jjjQ111Cm9HA6AHS7+",".......2ra++u+L3+++TaxxT311111QTOjjTQ111QsjjjjJjjOpj4jjjjjjjjjjjjjfLjjjj111QmmEA6BECW7r",".......XHL+u+++3+3LTuuxx3Q111QOjjT1111111QTjjjJjjO4OpjjjjjjjjjjjjjJjKjjj111TmPpACoECm7C","......-PHTu++L++3L+T-3uaT+QQQQOjT11111T-CrJOjjJjjO4i4KjjjjjjjjjjjjJKZjjsQ11jmPpBooAHm7m",".......rCPLTL+a+++33+-uaTrjjQQOT1111Qrm7777W+jJjjOIZZjjjjjjjjjjjjjJjjjsT111jmP6666cgm",".......C+CCCLTu+u+a-3-3+-CJsQQs1111Tgmmmm777mjJjjOjOpjjjjjjjjjjj+JTTQ111QT1j7mCAmAPm",".......mrjrCCC+TL+uCjL33g-T1QQQ111QgmmHHWmm77CJjjOp4iOjjjjjjJ++LQ11TL3zJNNQj7mgCPPm",".....mmmPgW-rCrP+xLCQQrrQ111QQ1111rmmSPrCPmm7m-jjOjIjjjj+++L111QQsJJ9DDCPmm777mmHW",".....mmgggmmW3-CrPC+QF2cT111Q1111TmmSJHH6cPm77rjjjj+JjjT111QQsNNNNCgWmm.......7mm",".....mmgHgmmmmW3-CCPPBecs11QQ1111rmmrAAAAcHg77J-++LT111QTsNNNNJCHmm",".......mmmmmmmmmW33CrrHW-jQQQ1111gmPlH666Bcgm7J111QOjjdddN-CHmm","........mmmmmmmmmmCL+CPCPm-1Q111QmmEB6YYBvmgm7JQjIiIZKrCWmm","..........mmmmmmvmCPmP-+P-T111Q1OmmCH6C6RBHg77rNdilHmmm","............mmmmvvCPmmmJQ1QQTOQ1jmmr6BoRAcHSm7rPmmm","..............mmmm-gm7mCQ1QQTOTQj7mYAHo6AcPm.m","................mmPmmmmCQ1QQTOTQj7mPHAHmAPm",".................mmmmWWJQ1QQTjTQj77mPCHHPmm","....................mmmmWCrCPWmCC777mSgWmW",".......................mmmmmmmm....77mHm","","","","",""]},
    {colors:[0xffffff,0x070a0d,0xfc9a1b,0x8c45cb,0x9f242f,0xf39aa2,0x35526d,0x9b9b55,0xfcfc92,0x8ea5b7,0xc373ff,0xebec2b,0x503016,0xcbcfd8,0xea606d,0x835571,0xbe6f1c,0x5e7c99,0xc174bf,0x1c2d3e,0x5d2c88,0xb98283,0x6c3746,0x995c40,0xa7aa25,0x42215e,0xecebbe,0xbabaaf,0xc9a2eb,0x8a689e,0xffcc91,0x8c3792,0xd4ebfa,0x60736d,0xa658ea,0xb36364,0xebe555,0x8a8172,0x40423c,0x615931,0xd797c0,0xaf96a6,0x7242ac,0x5e4d72,0x722029,0x9b75bc,0xabbfd1,0x8f9296,0x6f246b,0x1e1624,0xc481df,0x486483,0xed7984,0xefe4e7,0xf5b3b8,0x4b2334,0x585553,0xb661a7,0x283e57,0x831943,0xa16e88,0xc29b72,0x746b84,0x63579a],rows:["","","","","","","","","","","",".............................................................00000","..................................................0000000000000000000000","...........................................000000000000000000000000000000000",".....................................000000000000000000000000000000000000000000",".................................00000000000000000000000000000000000000000000000","...............................000000000000000000000000000000000000000000000000Rd","...............................JssR0000000000000000000000000000000000000RdrL+HkkG","..............................+7HkG3JsR00000000000000000000000000RdrL+UjNjjjWWjpk","..............................7qddLHpk33Os00000000000000000RdF+HHpjNjjjW6PPxxPPjkG",".............................pAFLBrdRL+Wkk3sR00000000drL+UNNNNjWNjhP6WWWWWW66PP6pkZ",".............................WP9drL+RB+RdFxHk3OsJJ+CNjNj6WWWWWWWjNh6PWW6666WWWWWjk+CDD","..........................3.W666hh9ddRLFxuLrbpyy3kjWWWWW66WWWWWWNjPWWW6W6666666WjkkjjjNCU",".........................3yGW66Ph666PLKrdul8okyy3pCWWWWWWWWWWWWWjj6WWj6P6WWW6666WpkjjNBxx",".........................kGW666hP6666666PLKAC3y3GjUWWWW6WmWWUWWWjj6WWjWW66WWWWWWWjk..NCN","..........................p666Ph666666666666jyy3GjWWWW66UUWUUWWWjNWWWWWWW66WWWWWWjkk","..........................W666hPPPPP6666666Wkyy3kjWWWWWWUWWUWWWWjjjWWWWWWW666WWWWjkk",".........................j6666666PPPPPP6666W3a33pjWWWWWWUWWmWWWWWNjWWWjWWWWWWWWjjjkk",".........................HjjWWWjW666PPPPPPPjyy3GjWWWWWWWUWWUWWWWWNjWWWjWWjjNNjppkGGGG",".....................kGGv3JLCW666666666PPP6kayGGj6WWWWWWWWUWWWWW6NjWjjNNppkkGGGGGGGGk","..................tFEdRRRdsREtHWWjWWjWWW6PWGa33kWWG3kWWWWWWWWWjjjjpppkGGGGGGGGGkkkkkkU","...............tJR00dsEFEV3JFEQEtpWW666666jyy3GpWpG3GWWWWjjNNpppkkkGGGGGGGkkkkkkkkkkkH","............G+d00dsdeQQQS55iJ3JEEOsdLWW666pyyGGjjjpkpjjNpppkkkkGGGkGGkMmkkkkkkkGkkkkkU","........G33Jd00s3sQSQ5eQROssR000RRdsEJGHWjGy3GGNjNjpppkkkkGGGGGkkkpM44ggkkkkGyy333GkkC",".......R+3E00syyyyyOV5iOs000REi3333333G3G333GGGkkkkkkGGGGGkkkkktt-pnnnffkkk3aayy3GkkkC",".......wrf0ROyyyyyyyys000Rsiyyyy3GGG33yyyy33GGkGGGGGGkkkkkkkkk-ttkpkkkkkkkGaaaaGj1NNpp","......hddR00GJVyyyys000dJL3yyy333yyyyyyyy3333GkGkk-fYkkkkkkkkkkkkkk-kkkkkkaaaaGNNNNN1p",".......Kd9dRstBs3yR00REyy3y333yyyyyyyyy33GGkkkpkkLzzlkkkkkkkkkkkkkzlFYkkk3yyy3jjUCCN1N",".......9dK99dRdJGJ00sOayy33yyyyyyyyy333GkkkkkkpkkFzlFkkkkkkkkkkkkkFFlltkkyyyypNC+BUCN1p",".......Ldr9K9KrdRd0dJJGyyyyayyyyy333GGkkkkkkkkkkkLFlYkkkkkkkkkkkk-fzzLkkG33yGNjLULCUN1N","........FKK99r999dRrKwRHyyyaay333GGkkkkkkkkkkkpkkFl44kkkkkkkkkkkkkLFL-kk3333pNxxx+xCC1k",".......2Bd99K9d9r9rRdwwR-yyyy33kkkkG333GGkkkkkpkkF4r4kkkkkkkkkkkk-xtkkkkG33GNjL+BLtHC1p",".......gDd9K9rr9rLKdKKwwF333GGkkkGyyyy333GkkkkpkkF4d4kkkkkkkkkkkkkpkMkkkGGGGNUnxxrtUj1p","......LUTdKKrK9K9KrdL9KwdkGGGGkk3aaaayGpppkGkkpkkF4z4Mkkkkkkkkkkkk+MXkkkGGGkNUzLFFxUN1N",".......HxUrdK9dKrK999LKKdpkkGGk3aaaa3pNN11NNkkpkkFlz4kkkkkkkkkkkkkkkkkkGGGGkNU++LLCCN",".......p+xxxrRK9KrdL+L99LppkGGkyaaa3jNNjNN11NkpkkFrd4-kkkkkkkkkkkpkGG333GGGkNjx+jxUj",".......NHkpxxxrRd9KxkJ99CpGGGG3yyy3jNCUUCCN11pkkkF44zJkkkkkkpkkkG33GG-PHffGk1NCxUUj",".....jjjCjjkpx+UrRdHGGUpGGGGGGyyyypNNCxB+UjN1NpkkFrlFtkkkkkG333GJGfLx6WpTNNN11NCUC",".....jjUjjjNjkkx+UxkGz2cGGGGG3333GNNjFxULCUN11pkk--kkkkG333GGvffBfpWjNN.......1NN",".....NjCjjNNjNjkkxxUCngckGGGG3333pNj++++fUCCN1ppkkkG333JGffffHppCNN",".......CjjNNNjjNjkkx++CjpkGGGG333jNUxUBLLLCCN1p333GvvfZZZHppjNN","........NjjNNNNjjNptkpU+UNpGGGGGGNNLLBLBFICUN1pGkYzlXHfUjNN","..........NjjjNNITpUNjkkpkG333GGkNN+UBxBrLUCN1pfffmTjNN","............jjjjIIpUNNNpGGGGGkGGkNN++Lrr+UUjNNppNNN","..............NjTNHCN1NpGGGGkkGGkNN++HFLxUUN.N","................jjUNNNNpGGGGkkGGkNNUUxUC+Uj",".................NCjjjjkGGGGkkkGk1NNUxUUUjN","....................Njjjjppppjjpp11NNCUCCC",".......................NjjjNNNN....11CCC","","","","",""]},
    {colors:[0x1b1c21,0xd8effb,0xff821d,0x63829f,0xa12023,0xf3a796,0xebec2b,0xa77656,0x5a4259,0xa0b9cc,0xfcfc92,0xea606d,0xa7aa25,0xc16018,0xaea18d,0x623417,0xffb643,0xfcd4c0,0x82602b,0x233a50,0x73706c,0x40607f,0xd49237,0xccd0d0,0xcd8f68,0xfa9663,0xccb2a8,0x422c33,0x9d4912,0xebe555,0x89939d,0xac4d52,0x485126,0x793c38,0xffcc91,0x9b9b55,0xa5732b,0xe86615,0xb8777a,0xc46a44,0xd1a585,0xe9e5dd,0x957f73,0x745c4b,0xff9340,0xef8590,0xf5b3b8,0x070a0d,0x9ca7af,0xa4353d,0x3c4e5f,0x402514,0x803c12,0x722029,0x596361,0x5e483b,0xbdbdbf,0xd87b22,0xfcac76,0x53718d,0x7b7f83,0xbe4415,0xb26268,0xecebbe],rows:["","","","","","","","","","","",".............................................................00000","..................................................0000000000000000000000","...........................................000000000000000000000000000000000",".....................................000000000000000000000000000000000000000000",".................................00000000000000000000000000000000000000000000000","...............................0000000000000000000000000000000000000000000000000P","...............................dQQf000000000000000000000000000000000000000PPPPQBB","..............................AzTid2dir0000000000000000000000000000PPPPPPrrjjjjsB","..............................c-nnuSxdV2dxr00000000000000000PPPPQQr000jOOllSSSlrBB",".............................xtMuYUFFukTidVsr000000000PPPPPP000jPrXlOjjOOOOOOllOsBo",".............................OlMnUuYFYYFFMSHidAiiQfPPP00OOjjjjjj0PXOljjlOOOOOOOOPB7rwT","..........................I.TOll3XMnnFuMkyuU6fII2BrjjjjjOljjjjjj0PXOOOOOOOllOOOO0dsrrr0rS",".........................2IVOOll3llllu9UnyeacAII2QrjjjjjjOjjjjjj0PljjjOlOOjjOOlljQBr00Ykk",".........................dBrOll3llllllllXu9twmI22f8jjjjOO8jOOOOjjfOjjjjOlOOOOOjjOPB..0r0","..........................TOOll3lllllOOlllllrgI22rOjjjOO88j88jjjjPOjjjjjOOlOjjjOO0dd","..........................rOOOXlllllllllOOOjigI2drjjjjjj8Oj8OjjjjfjjjjjjjjOOOjjjjjdd",".........................rOOOlllllllllllOOljmg22Qjjjjjjj8jj8jjjjjPjjjjjjjjjjjjjjjPBB",".........................ij0jjjjjllllllllllrgg22fjjjjjjj8jO8jjjjj0rjjjjjjjj00PQsdBBBB",".....................dBBVdArjjOlllllllllllligI2BjljjjjjjOj8Ojjjjl0fjjj0PfQZBBBBB22BBd","..................VAQQrrPfxG7DiTj0jOjjjjlljAg22ZjOVmijjjjjOjjjjj0fsfsdBBBBB22BBBddddZT","...............VdT0Pi7JE5I2mEqbWDxrjOlllll0gg22fjxB2Brjjjjj0PfQssddBB222VBBdddddddddZH","............Vif0PiohbbJJK5q5I2moAsfr0jjOlOfgI2B0jrxdQ00PfQsddddB22dBBdZdddddddBBBdddZH","........d222x0rA2ybKb5bJhWDQr000PwQiAVdiTjAI22B000PQssddddB22BBBddsdZsddddddVII222Bdsr",".......FGmm00i22222ppJpDQP00TAV222222VVVV22mV2Bdsdddd222BBBddddDoDsddddddddVgggI2Vdddr",".......1UV00VIIIIIII2ir00TAIIII22VVVV2222222B2dB222BBdddddddddDoodsdddddddVggggVPL00fx","......3nFFY0BomIIIIAr00imGmIIIVVVIIIIIIII22222dBddDDoddddddddddddddDddddddggggD00000Lf",".......9nMnFKo7q2IT00TmgImIVVVIIIIIIII2222Bdddsddo++Cddddddddddddd+Ce+ddd2gggVrrTrr0LP",".......MnUMMnFhpBs00AggIImmIIIIIIIII222BBdddddsddo+CedddddddddddddEqeCodBIIIIf0rSSSj0Lf",".......un9MUM9UnFe0fmoAII2IgIIII2222BBdddddddddddoeCoddddddddddddVG+veddB222d0rkjr0O0LP","........MUUMMMMMMnFeq1FHIIIggI222BBdddddddddddsddEC44dddddddddddddeMeVdd2222f0SjrrrrjLs",".......2GnMMUMnMMM9Fn11FA22gI22BdddB2222BdddddsddENq4dddddddddddddkodddd2222PrSr8rTTjLQ",".......dHnMUM9MMMuUn9911e2222BdddVIII22222BdddsddE4nNdddddddddddddsdZZdd222B0SxrS8TTrLf","......YSrnU9MUM9MUUnuM91ndBB2BddVggggIVsfQsVddsddE4+4Zdddddddddddd7Z4ddd222d0OxrOOrO0LP",".......HkSUnUMn99UMMMu99nsdd22dVgggg2Q00LL0PZdsddECvNdddddddddddddsdddBB222d0OOjOrrO0",".......Q7kkkUFUMUMnuGuMMuQsB22Bggggmr00000L0PZsddEqnNDddddddddddZsdBB222BB2d00Sr0rO0",".......0HdikkSUFnMUkdEMMTsB22B2IIg2r0rTTrr0LLfsddEN4+oddddddsZddB22VD7kAVd2dL0OSOOr",".....rrrTPPsQkYSM1nHBBAQB2222222IIQ00rSkkS00LPsddEqCEoddssdd2222IBAeXOOff000LL0rTr",".....r0OPr00PsskYSkdBI2fB22222222V00jYOjr0S00LQddDdZsddB2222BBVVmdxrr00.......L00",".....0r8fr0000Psskk8fAdfd22222222Q00YjrrTrrO0LsssddB222IBVVVVdsQr00",".......rrr000000PsskYYrridB222222r0SOjOrrr0O0Ls222BBdVooodsfP00","........0rr0000000QodTSkS0Q22222B00krrSSrR0O0LsBdC+CZdGHr00","..........0rrr00RrfS0fsdfiV22222d00kjOOjOrrO0LsVdvxfP00","............rrrrRRxS000sB22BBdB2d00krrSOj0Or00QfP00","..............0rr0Hj0L0Q222BBdB2d00SjjOOrrO0.0","................0rS0P00Q222BBdB2d00Orrr0rS0",".................0rrrrrsB22BBdB2dL00S8rOSr0","....................00rrrQQQfrrffLL00rOrrr",".......................0rrr0000....LLrrr","","","","",""]},
    {colors:[0xf6252d,0xd8effb,0x070a0d,0xebec2b,0x5b7a98,0xf08993,0x7e511f,0xfcfc92,0x294059,0x9fb3c4,0xba993b,0xb44f57,0xa4848a,0xfc9a1b,0x41311b,0x9a1321,0x696c58,0xd36b13,0xd6cfc1,0xea606d,0xc6a3a1,0x907e32,0x405c7b,0x162534,0xe1b737,0x683842,0xb04e27,0xffcc91,0x8094a8,0xc62329,0x6b131f,0xbbd1e5,0xc29b72,0xf5b1b7,0x91676a,0xdc4734,0x97333d,0xebe555,0x9b9b55,0x4d5052,0x7d8081,0xb96d74,0x8e5b40,0x594f29,0xecebbe,0x3e343d,0xa3a3a6,0xa7aa25,0x2d161c,0xdddede,0x5e6e7a,0x8b7b51,0x7c2c28,0xbdbdbf,0x963f1d,0xb76a23,0x685544,0x9e9370,0x824851,0xbb3c44,0xaa812a,0xbe8481,0xa26c3a,0x65435a],rows:["","","","","","","","","","","",".............................................................00000","..................................................0000000000000000000000","...........................................000000000000000000000000000000000",".....................................000000000000000000000000000000000000000000",".................................00000000000000000000000000000000000000000000000","...............................0000000000000000000000000000000000000000000000000t","...............................pAAt00000000000000000000000000000000000000tfQuMMnn","..............................DCJnnJpAt000000000000000000000000000tfQuMM2nn888nnn","..............................LIiNsDnnnJpX00000000000000000ttfuMMnnnnn88mOmOOmmnnn",".............................nBKKERNNsOJJnJQt00000000tfQuM22nnn82n4mm88888888mmDnnV",".............................8mKvRcENEENNKgDJJpAQQuM2nnnD8888888n248m88mm88888882nDJHH","..........................J.J8mm44sRNNsKOrcR3nDJJnM888888m888888nnO888m88mmmmm88nnnJJJnJD",".........................JJJ8mmm4mmmms99irV7LnDJnnJ8888888888888n2m88J8m888888mm8nnnnnEgg",".........................nnJ8mm4mmmmmmmmOs9BHJDJnnD8888m8-88D888n2D88888mm8888888nn..MJM","..........................n8mmm4mmmmmmmmmmmmnDDJnn8888mmDD8DD888n28888888mm888888nnn","..........................88mm4mmmmmmmmmmmm8nDJnnn888888-88-888882J88888888m88888nnn",".........................n8mmmmmmmmmmmmmmmm8JDJnn8888888-88-888882n888n88888888nnnnn",".........................JJn88888mmmmmmmmmmnDDJnn8888888-88-888882n888n88nnnn2nnnnnnn",".....................nnnJJpQJ8mmmmmmmmmmmmmnDJnnnm88888888DD8888mnn8nn22nnnnnnnnnnnnn","..................JQAXztttXFbDJ88n88n888mm8JDJnn88JJJ8888888888nn2n2nnnnnnnnnnnnnnnnMJ","...............JQz00XFZZkWJDEkjcDn88mmmmmmnDDnnn8nnJnn888nnnnn2nnnnnnnnnnnnnnnnnnnnnMD","............JpX00XFRjj55xkkcDnDyAQAXQJ88mmnDJnnnnnnn2nn2nMnnnnnnnnnnnnMennnnnnnnnnnnMD","........JJJUX00AJKjxj5j5iEWAt000tzXqApJJJnnDJnnnnn2nnnnnnnnnnnnnnnneSSTTnnnnnJJJJnnnMJ",".......NgJG00AJJJJJOF5yWA000zqUJJJJJJnnnnJJJnnnnnnnnnnnnnnnnnnJDODn6q6HennnJDDDDJnnnnJ",".......vRHttpJJJJJJJJA000zqUDJJJJJJJJJJJJJJJnnnnnnnnnnnnnnnnnnJgOnMnnnnnnnJDDDDJM2MMMJ","......4vNN5tnOUDDJJA000XUEJJJJJJJJJJJJJJJJJnnnnnnnDUynnnnnnnnnnnJnJJnnnnnnDDDDJnnnM22M",".......9vKNNKgPKJDz00zGDDJJJJJJJJJJJJJJJnnnnnnnnnEFbZnnnnnnnnnnnnnFZkynnnJDDDJnJDJJn22",".......9vRKKRNiOnu00bgDDJJJDJJJJJJJJJJnnnnnnnnnnnEFcknnnnnnnnnnnnnckkFgnnJJJJnnJgPgJM2n",".......sv9KRK99NNZtqDOJJJJJDDJJJJJJnnnnnnnnnnnnnnEcFynnnnnnnnnnnnJyFbcnnnJJJnnJVDleDn2M","........K9RK99K9KNNkK1NDJJJDDJJJnnnnnnnnnnnnnnMnnEFffnnnnnnnnnnnnJKKEJnnnJJJnnOUll6HJ2n",".......dEv9KR9RK999Nv11NJJJDJJJnnnnnnnnnnnnnnnMnnEARAMnnnnnnnnnnnJDgnnnnnnnnnJClPalHJ22",".......TURKRK99K9sRv9911KJnnnnnnnnJJJJJJnnnnnnnnnEfiAMnnnnnnnnnnnnnMMMnnnnnnnDqlOaGHJ2M","......EDMvR99RK9KR9Ns99vinnnnnnnJDDDDJnnMMMJnnnnnEfbfMnnnnnnnnnnnJgMuMnnnnnnnDqaaa6Dn2M",".......DOgRNR9v999KK9s9vNMnMnnnJDDDDJnn22222nnnnnEZbAJnnnnnnnnnnnnnnnnnnnnnnMDllYYJDn",".......nDOOORNRKR9vEOs99sM2nnnnDDDDDnnnnn2222MnnnEkiAJnnnnnnnnnnnnnnnnnnnnnn2ngleGDn",".......nDnnOOgRNRKROnEKKJMnnnnJJDDJnnJDDJJn22MnnnEAAFEnnnnnnnnnnnnnn8DmJHHnn2nDgUDn",".....nnJJnnnngEgK1vDnnHnnnnnnnJJJJnnnJgPgDnn22MnnEkFcgnnnnnnnnnnDeHVO88nnMM222nJDJ",".....nnDnnnnnnngEDOnn+dHnnnnnnJJJnnnJwUUYegn222nnJJnnnnnnnnnneHHPennnMM.......2MM",".....nnDMnnnnnnnngODnGhennnnnnnJJnnnEGllG6HDM2MMnnnnnnJDnJHHHennnMM",".......JnnnnnnnnnnnOEEJnnnnnnnnnnnngUHlYYYHDM2MnnnJJJHwwwennMMM","........nJnnnnnnnnnDnJDEDnnnnnnnnnnValPPaQeDM2MnMybZQegDnMM","..........nJnnnnQJnDnnnnnJJJJnnnnnnEDlgloaHDM2MHHWpeMMM","............nJnnQunDnnnnnnnnnnnnnnnElYaolHUJM2MnMMM","..............nJeMDJn2nnnnnnnnnnnMnPlUal6HDn.M","................nJDnnnnMnnnnnnnnn2nDH6HelDn",".................MJJnnMnnnnnnnnnn22nggHUDnn","....................nnJnnnnnnnnnM222nJDJJJ",".......................MJJJnMMM....22JJJ","","","","",""]},
  ];
  // END MINI CARD
  const spot=colors.length;
  for(let k=0;k<56;k++)colors.push(0x020718+k*0x010102+Math.round(k*.62)*0x100);
  const photo=colors.length;
  colors.push(...miniPalette);
  const banks=new Uint32Array(1024);
  for(let i=0;i<banks.length;i++){
    const c=colors[i&255];
    banks[i]=c==null?0x8000:((c>>19)&31)|((c>>6)&992)|((c<<7)&31744);
  }
  const dim=banks.map((v,i)=>i<256 && !(v&0x8000)?(v&0x7bde)>>>1:v);
  const art=new Uint8Array(1024*64);
  function sprite(first,w,h,paint){
    const data=new Uint8Array(w*h);
    function rect(x,y,width,height,c){
      for(let j=y;j<y+height;j++)data.fill(c,j*w+x,j*w+x+width);
    }
    function text(word,y,scale,color,italic=false,width=scale,center=w/2){
      const x=Math.floor(center-(word.length*6-1)*width/2);
      for(let k=0;k<word.length;k++){
        const glyph=glyphs[word[k]];
        if(!glyph)continue;
        for(let j=0;j<7;j++){
          const row=parseInt(glyph.slice(j*2,j*2+2),16);
          const skew=italic?Math.floor((6-j)*scale/3):0;
          for(let i=0;i<5;i++)if(row&(16>>i))rect(x+(k*6+i)*width+skew,y+j*scale,width,scale,color);
        }
      }
    }
    paint(rect,text);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const tile=first+(y>>3)*(w>>3)+(x>>3);
      art[tile*64+(y&7)*8+((x&7)^3)]=data[y*w+x];
    }
    return {first,w,h,data};
  }
  const cards=['MINI','SKYLINE','ELISE','M3'].map((label,i)=>sprite(i*252,112,144,(box,text)=>{
    box(0,0,112,136,1);
    box(1,1,110,134,i?9:11);
    for(let j=0;j<22;j++)box(2,2+j,108,1,15+(i?10-(j>>1):23-j));
    if(!i){
      text('MINI',4,1,1,true,2,36);
      text('COOPER S GT',14,1,1,true,1,36);
      text('96',4,3,1,true,3,88);
      text('96',2,3,2,true,3,87);
      // A blue spotlight and long contact shadow like the factory cards.
      for(let y=24;y<135;y++)for(let x=2;x<110;x++){
        const falloff=Math.hypot(x-49,y-77)*.83;
        const shadow=Math.hypot((x-55)*.19,y-98+(x-55)*.24);
        const light=Math.max(0,55-falloff)*Math.min(1,(shadow/12)**2);
        box(x,y,1,1,spot+Math.round(light));
      }
      miniPhoto.forEach((row,y)=>{
        for(let x=0;x<row.length;x++){
          const index=ink.indexOf(row[x]);
          if(index>=0)box(x+8,y+46,1,1,photo+index);
        }
      });
    }else{
      text(label,7,2,1,true);
      text(label,5,2,10,true);
      box(2,24,108,110,1);
      for(let j=0;j<102;j++)box(4,28+j,104,1,j<48?8:12);
      for(let j=0;j<2;j++)for(let k=0;k<26;k++)if((j+k)%2===0)box(4+k*4,122+j*4,4,4,9);
      box(46,61,20,18,10);box(50,65,12,14,12);box(42,74,28,19,10);
      box(53,78,6,6,1);box(55,83,2,6,1);
    }
    box(0,136,112,8,1);
    text(i?'LOCKED':'HIGH GRIP',136,1,i?10:2,false,2);
  }));
  const arrows=[0,1].map(reverse=>sprite(1008+reverse*8,16,32,box=>{
    for(let y=1;y<31;y++){
      const x=Math.floor(Math.min(y,31-y)*.66);
      const left=reverse?10-x:x;
      box(left,y,6,1,13);
      box(left+1,y,4,1,3);
      box(left+1,y,1,1,2);
    }
  }));
  // The factory photos have a trailing partial tile. Erase the entire
  // original row before inserting our tile-aligned replacements.
  const empty={w:8,h:144,data:new Uint8Array(8*144)};
  function layout(state,place){
    if(state==='arrow')place(arrows[0],60,15);
    if(state==='summary'){place(empty,37,4);place(cards[0],38,4);}
    if(state==='page'||state==='confirmed'){
      cards.forEach((card,i)=>{place(empty,1+i*15,8);place(card,2+i*15,8);});
      if(state==='page')place(arrows[1],0,15);
    }
  }
  // The 496-wide cabinet uses 2x2 tile digits in the transmission
  // chooser. Only replace the two exact donor values while visible.
  function speeds(){
    const p=root.ReduxVehicles.resolve('mini-cooper-s-gt').physics;
    // Displayed road speed calibrated against the live arcade HUD.
    return [p.automatic,p.manual].map(step=>String(Math.round(step*207.36)));
  }
  // Software tilegen has already rasterized the tile layer. Test for
  // two matching leading threes and a distinct last digit on each side
  // before drawing over the two numbers, never the transitioning cards.
  function softwareSpeeds(front){
    function same(a,b){
      let ink=false;
      for(let j=184;j<200;j++)for(let k=0;k<16;k++){
        const row=j*496+k;
        if(front[row+a]!==front[row+b])return false;
        if(front[row+a]>>>24)ink=true;
      }
      return ink;
    }
    if(!same(136,152)||!same(136,376)||!same(392,408)||same(136,168))return;
    speeds().forEach((digits,i)=>{
      const start=i?376:136;
      for(let y=0;y<16;y++)for(let x=0;x<48;x++){
        const row=parseInt(glyphs[digits[x>>4]].slice((y>>1)*2,(y>>1)*2+2),16);
        const bit=Math.floor((x%16)/3);
        const lit=bit<5 && (row&(16>>bit));
        front[(184+y)*496+start+x]=lit?(y<5?0xff88bbff:y<9?0xffffffff:0xffffb72a):0xff081020;
      }
    });
  }
  function patchDigits(map,x,old,value){
    for(let row=0;row<2;row++)for(let i=0;i<6;i++){
      const index=(23+row)*32+((x+i)>>1),shift=(x+i)&1?0:16;
      if(((map[index]>>>shift)&65535)!==0x300+4*old[i>>1]+2*row+(i&1))return;
    }
    for(let row=0;row<2;row++)for(let i=0;i<6;i++){
      const index=(23+row)*32+((x+i)>>1),shift=(x+i)&1?0:16;
      const id=0x300+4*value[i>>1]+2*row+(i&1);
      map[index]=(map[index]&~(65535<<shift))|(id<<shift);
    }
  }
  let currentPaint=0;
  function selectPhoto(index){
    if(index===currentPaint)return;
    const variant=miniVariants[index-1];
    const rows=variant?.rows || miniPhoto;
    colors.splice(photo,miniPalette.length,...(variant?.colors || miniPalette));
    for(let i=0;i<banks.length;i++){
      const c=colors[i&255];
      banks[i]=c==null?0x8000:((c>>19)&31)|((c>>6)&992)|((c<<7)&31744);
      dim[i]=i<256 && !(banks[i]&0x8000)?(banks[i]&0x7bde)>>>1:banks[i];
    }
    // The silhouettes are identical. Only replace opaque photo indices.
    rows.forEach((row,j)=>{
      for(let i=0;i<row.length;i++){
        const c=ink.indexOf(row[i]);
        if(c<0)continue;
        const x=i+8,y=j+46;
        cards[0].data[y*112+x]=photo+c;
        art[((y>>3)*14+(x>>3))*64+(y&7)*8+((x&7)^3)]=photo+c;
      }
    });
    currentPaint=index;
  }
  function install(renderer,h,u,state,index=0){
    if(state)selectPhoto(index);
    const previous=renderer.compactTiles;
    if(!state&&!previous)return;
    const q=renderer.device.queue;
    if(!renderer.gpuTilegen){
      if(!u[9])return;
      const front=new Uint32Array(h.buffer,u[9],496*384).slice();
      if(state==='summary' && !front.subarray(36*496+304,36*496+416).some(c=>c>>>24))state='gears';
      if(state==='gears'||state==='summary')softwareSpeeds(front);
      layout(state,(s,x,y)=>{
        for(let j=0;j<s.h;j++)for(let i=0;i<s.w;i++){
          const c=colors[s.data[j*s.w+i]];
          if(c!=null || s===empty)front[(8*y+j)*496+8*x+i]=c==null?0:0xff000000|c;
        }
      });
      q.writeTexture({texture:renderer.front},front,{bytesPerRow:496*4},[496,384]);
    }else{
      if(!u[26]||!u[28])return;
      const tile=renderer.tileMemory, origin=u[26];
      const map=new Uint32Array(h.buffer,origin+names,32*26).slice();
      // Summary art appears a field after the state change and clears
      // before the grid. Only cover a real card in layer zero.
      if(state==='summary' && map[4*32+19]!==0x31003101)state='gears';
      if(state==='gears'){
        const [at,mt]=speeds();
        patchDigits(map,17,'337',at);
        patchDigits(map,47,'344',mt);
      }
      if(state){
        const flash=state==='confirmed' && (map[10*32+5]&0x20000000)===0;
        layout(state,(s,x,y)=>{
          for(let j=0;j<s.h/8;j++)for(let i=0;i<s.w/8;i++){
            const k=(y+j)*32+((x+i)>>1),shift=(x+i)&1?0:16;
            const id=s===empty?0x20:base+s.first+j*s.w/8+i;
            map[k]=(map[k]&~(65535<<shift))|(id<<shift);
          }
        });
        q.writeBuffer(tile,patterns,art);
        q.writeBuffer(tile,palette,flash?dim:banks);
      }else{
        q.writeBuffer(tile,patterns,h.buffer,origin+patterns,art.byteLength);
        q.writeBuffer(tile,palette,h.buffer,origin+palette,banks.byteLength);
      }
      q.writeBuffer(tile,names,map);
      renderer.tilePending=true;
    }
    renderer.compactTiles=state;
  }
  if(typeof module==='object')module.exports=install;
  else root.installCompactTiles=install;
})(globalThis);
