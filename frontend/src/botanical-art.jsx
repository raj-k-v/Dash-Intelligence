import React, { memo, useEffect, useRef, useState } from 'react';
import { butterflyGeometry, leafGeometry, makePlant, roseGeometry } from './botanical-geometry.js';

const garden = [
  makePlant('27% 53%', 7.6, -.8, [
    [[245,147],[109,55],95,{bloom:1.23}],
    [[163,125],[72,92],225,{curl:-14}],
    [[135,138],[54,170],330,{curl:13}],
    [[213,142],[213,61],250,{bloom:1.04}],
    [[234,137],[275,36],395,{bloom:1.03}],
    [[262,148],[322,78],470,{bloom:.72}],
    [[175,144],[161,93],470,{bloom:.65}],
  ]),
  makePlant('61% 47%', 8.4, -2.3, [
    [[377,147],[367,48],145,{bloom:1.24}],
    [[394,135],[433,72],260,{bloom:.85}],
    [[445,142],[464,38],315,{curl:-12}],
    [[486,148],[506,62],200,{bloom:1.08}],
    [[533,138],[555,38],265,{bloom:1.21}],
    [[563,138],[609,66],445,{bloom:.9}],
    [[606,138],[645,37],455,{curl:13}],
    [[648,156],[690,67],290,{bloom:1.15}],
    [[683,151],[737,40],450,{bloom:.8}],
    [[716,148],[786,79],490,{bloom:1.05}],
    [[744,159],[840,135],510,{curl:-12}],
    [[755,135],[817,42],560,{bloom:.78}],
  ]),
  makePlant('34% 71%', 7.2, -3.1, [
    [[195,197],[113,228],195,{curl:12}],
    [[191,196],[154,249],315,{bloom:1.13}],
    [[244,208],[219,267],365,{bloom:.86}],
    [[292,199],[243,235],500,{bloom:.56}],
    [[323,211],[307,271],320,{bloom:1.1}],
    [[331,211],[374,257],450,{bloom:.87}],
    [[369,207],[408,273],530,{curl:-10}],
    [[418,205],[457,259],420,{bloom:.98}],
  ]),
  makePlant('70% 71%', 8.9, -1.4, [
    [[516,202],[512,272],330,{bloom:.89}],
    [[554,207],[573,255],505,{bloom:1.1}],
    [[607,206],[645,273],410,{bloom:1.22}],
    [[639,216],[699,244],510,{bloom:.85}],
    [[699,199],[733,260],275,{bloom:.97}],
    [[718,212],[788,242],430,{bloom:1.01}],
    [[754,205],[826,220],590,{curl:13}],
    [[793,188],[849,189],670,{bloom:.55}],
  ]),
];

const weave = [
  makePlant('22% 63%', 8.8, -2.2, [
    [[175,169],[227,151],480,{curl:-10}],
    [[308,194],[345,221],550,{sweep:.36}],
    [[410,166],[450,152],720,{curl:9}],
  ], .76),
  makePlant('70% 56%', 7.4, -3.6, [
    [[545,156],[582,147],540,{curl:-9}],
    [[673,204],[711,179],680,{curl:10}],
  ], .76),
];

const draftGarden = [
  makePlant('22% 60%', 7.5, 0, [
    [[181,200],[123,148],20,{bloom:.64}],
  ]),
  makePlant('77% 18%', 9.1, 0, [
    [[626,75],[664,102],20,{bloom:.71}],
  ]),
  makePlant('80% 85%', 12.2, 0, [
    [[729,223],[648,291],20,{bloom:.62}],
  ]),
];

const sprig = makePlant('8% 81%', 10.7, -.8, [
  [[16,104],[273,51],95,{curl:-13,sweep:.34}],
  [[149,80],[128,37],350,{bloom:.87}],
  [[191,71],[200,28],455,{bloom:.57}],
  [[229,57],[248,25],540,{bloom:.76}],
  [[179,82],[219,92],585,{curl:7}],
], .82);

const sidebarGarden = [
  makePlant('89% 100%', 9.8, -1.8, [
    [[31,525],[23,426],90,{sweep:.16}],
    [[23,426],[29,333],275,{sweep:.24}],
    [[29,333],[19,251],470,{sweep:.25}],
    [[19,251],[28,180],680,{sweep:.23}],
    [[27,459],[12,423],350,{bloom:.48,sweep:.38}],
    [[27,380],[12,362],500,{curl:4}],
    [[27,310],[13,290],620,{bloom:.42}],
    [[22,260],[11,232],750,{bloom:.39}],
    [[23,215],[14,191],840,{curl:-4}],
  ], .45),
  makePlant('80% 38%', 7.8, -3.5, [
    [[28,181],[19,119],795,{sweep:.25}],
    [[19,119],[27,62],965,{sweep:.28,curl:-4}],
    [[21,152],[10,129],1050,{bloom:.4}],
    [[22,106],[13,82],1170,{bloom:.36}],
  ], .43),
];

const dew = [[101,42],[131,65],[67,119],[95,213],[127,288],[178,279],[225,263],[285,254],[599,60],[618,37],[712,37],[778,28],[801,93],[845,96],[858,133],[835,168],[768,200],[797,269],[723,281],[697,278],[706,23],[47,160]];

function Leaf({ shape }) {
  const { point, angle, size, bend, delay } = shape;
  const { blade, vein } = leafGeometry(bend);
  return <g transform={`translate(${point.join(' ')}) rotate(${angle}) scale(${size})`}>
    <g className="botanical-leaf" style={{ '--growth-delay': `${delay}ms` }}>
      <path d={blade} />
      <path className="botanical-leaf-vein" d={vein} />
    </g>
  </g>;
}

function Bloom({ position }) {
  const [x, y, size, delay] = position;
  const { petals, spiral, lip } = roseGeometry(x, y, size);
  const tilt = (x + y) % 31 - 15;
  return <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${size})`}>
    <g className="botanical-bloom" style={{ '--growth-delay': `${delay}ms` }}>
      <g className="botanical-petals" style={{ '--petal-breeze': `${5 + (x % 40) / 10}s`, '--petal-phase': `${-y * .03}s` }}>
        {petals.map(({ shape, fold }, index) => <g key={shape} className="botanical-rose-petal" style={{ '--petal-delay': `${index * 85}ms` }}>
          <path d={shape} fill="var(--garden-bloom)" />
          {fold && <path className="botanical-rose-trace botanical-rose-fold" pathLength="1" d={fold} />}
        </g>)}
        <path className="botanical-rose-trace botanical-rose-center" pathLength="1" d={spiral} />
        {lip && <path className="botanical-rose-trace botanical-rose-center" pathLength="1" d={lip} />}
      </g>
    </g>
  </g>;
}

function Vine({ plant }) {
  return <g className="botanical-vine" style={{
    transformOrigin: plant.anchor, '--breeze': `${plant.breeze}s`, '--phase': `${plant.phase}s`,
  }}>
    {plant.stems.map(({ path, delay, duration }) => <path className="botanical-stem" key={path} d={path} pathLength="1"
      style={{ '--growth-delay': `${delay}ms`, '--grow-duration': `${duration}ms` }} />)}
    {plant.leaves.map((shape, index) => <Leaf key={index} shape={shape} />)}
    {plant.flowers.map(position => <Bloom key={`${position[0]}-${position[1]}`} position={position} />)}
  </g>;
}

const flights = [
  'M-24 138 C69 112 104 19 199 20 C250 19 250 57 229 61 C204 64 217 29 279 36 C353 44 376 5 464 22 S650 49 723 27 S837 17 902 -12',
  'M906 197 C799 228 747 213 728 241 C708 275 657 284 598 264 C546 246 515 289 422 280 S263 240 197 263 S25 292 -28 258',
  'M902 57 C799 13 734 13 674 37 C638 52 594 17 570 25 C540 33 557 68 577 54 C600 34 549 12 482 16 S338 43 284 43 S124 24 -23 69',
  'M-24 268 C58 306 116 237 183 253 C235 266 283 289 347 276 C404 265 380 230 356 244 C335 259 369 291 434 292 S619 255 680 273 S817 276 907 233',
];


const perches = garden.flatMap(plant => plant.flowers);

function visitRose([flowerX, flowerY, size], side) {
  const x = flowerX + size;
  const y = flowerY - 11 * size;
  const edge = side < 0 ? -32 : 912;
  const first = edge + (x - edge) * .43;
  const second = edge + (x - edge) * .81;
  const lift = 30 + Math.random() * 35;
  // Mirrored curves meet at the flower, making the landing the midpoint of the path.
  return {
    path: `M${edge} ${y + lift}C${first} ${y + lift + 22} ${second} ${y - 26} ${x} ${y}C${second} ${y + 26} ${first} ${y - lift - 22} ${edge} ${y - lift}`,
    keyPoints: '0;.5;.5;1', keyTimes: '0;.30;.58;1',
    keySplines: '.19 .12 .55 1;.2 .2 .8 .8;.4 0 .7 .96',
  };
}

function Butterfly({ flight }) {
  const { hindwing, forewing, spot, body, antennae } = butterflyGeometry;
  return <g className={`botanical-butterfly${flight.visiting ? ' is-visiting' : ''}`}
    style={{ '--flight-time': `${flight.seconds}s`, '--wingbeat': `${flight.wingbeat}s`, '--butterfly-lean': `${flight.lean}deg` }}>
    <animateMotion {...flight.trajectory} dur={`${flight.seconds}s`} fill="freeze" calcMode="spline" />
    <g className="botanical-butterfly-bank">
      <g transform={`scale(${flight.size})`}>
        {[-1, 1].map(side => <g key={side} transform={`scale(${side} 1)`}>
          <g className="botanical-wing" fill="var(--garden-text)">
            <path d={hindwing} />
            <path d={forewing} />
            <path className="botanical-wing-spot" d={spot} fill="var(--garden-bloom)" />
          </g>
        </g>)}
        <path d={body} fill="var(--garden-vine)" />
        <path d={antennae} fill="none" stroke="var(--garden-vine)" strokeWidth=".055" strokeLinecap="round" />
      </g>
    </g>
  </g>;
}

function GardenVisitors() {
  const scene = useRef(null);
  const [flight, setFlight] = useState(null);
  const [visitors, setVisitors] = useState([]);
  useEffect(() => {
    const svg = scene.current.ownerSVGElement;
    const hero = svg.parentElement;
    let timer;
    let previous = -1;
    let passes = 0;
    let id = 0;
    const visitorTimers = new Set();

    function newFlight(trajectory, visiting, side) {
      return { id: ++id, trajectory, visiting, seconds: 7.2 + Math.random() * 2,
        wingbeat: .175 + Math.random() * .023, size: 13.5 + Math.random() * 3.5, lean: side * -14 };
    }

    function schedule(first) {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const delay = first ? 1600 + Math.random() * 1200 : 2600 + Math.random() * 5500;
      timer = window.setTimeout(() => {
        const next = previous < 0 ? Math.floor(Math.random() * flights.length)
          : (previous + 1 + Math.floor(Math.random() * (flights.length - 1))) % flights.length;
        const visiting = passes % 3 === 0;
        passes += 1;
        if (!visiting) previous = next;
        const perch = perches[Math.floor(Math.random() * perches.length)];
        const side = visiting ? (perch[0] < 440 ? -1 : 1) : (next === 0 || next === 3 ? -1 : 1);
        const trajectory = visiting ? visitRose(perch, side) : {
          path: flights[next], keyPoints: '0;.23;.48;.74;1', keyTimes: '0;.19;.5;.79;1',
          keySplines: '.28 .12 .68 .93;.32 .05 .79 .9;.24 .2 .72 .95;.33 .15 .74 .85',
        };
        const nextFlight = newFlight(trajectory, visiting, side);
        setFlight(nextFlight);
        timer = window.setTimeout(() => {
          setFlight(null);
          schedule(false);
        }, nextFlight.seconds * 1000);
      }, delay);
    }

    function visitFromPointer(event) {
      if (event.button !== 0) return;
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      const distance = ([x, y]) => (point.x - x) ** 2 + (point.y - y) ** 2;
      const perch = perches.reduce((closest, rose) => distance(rose) < distance(closest) ? rose : closest);
      const side = point.x < 440 ? -1 : 1;
      const visitor = newFlight(visitRose(perch, side), true, side);
      setVisitors(current => [...current.slice(-1), visitor]);
      const timeout = window.setTimeout(() => {
        visitorTimers.delete(timeout);
        setVisitors(current => current.filter(item => item.id !== visitor.id));
      }, visitor.seconds * 1000);
      visitorTimers.add(timeout);
    }

    const syncVisibility = () => { setFlight(null); setVisitors([]); schedule(true); };
    schedule(true);
    hero.addEventListener('pointerdown', visitFromPointer);
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      window.clearTimeout(timer);
      visitorTimers.forEach(timeout => window.clearTimeout(timeout));
      hero.removeEventListener('pointerdown', visitFromPointer);
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  return <g ref={scene}>
    {flight && <Butterfly key={flight.id} flight={flight} />}
    {visitors.map(visitor => <Butterfly key={visitor.id} flight={visitor} />)}
  </g>;
}

export const GardenArt = memo(function GardenArt({ variant = 'hero', growth = 0 }) {
  const hero = variant === 'hero';
  const foreground = variant === 'weave';
  const sidebar = variant === 'sidebar';
  const display = hero || foreground;
  const planting = hero ? garden : foreground ? weave : sidebar ? sidebarGarden : [sprig];
  return <svg className={`botanical-art botanical-art-${variant}`} viewBox={display ? '0 0 880 310' : sidebar ? '0 0 34 520' : '0 0 300 122'}
    preserveAspectRatio={sidebar ? 'xMaxYMax meet' : undefined}
    aria-hidden="true" focusable="false">
    {hero && <g className="botanical-dew">
      {dew.map(([x, y], index) => <circle key={`${x}-${y}`} cx={x} cy={y} r={index % 4 === 0 ? 1.55 : .85}
        opacity={index % 3 === 0 ? '.63' : '.32'} />)}
    </g>}
    {planting.map(plant => <Vine key={plant.anchor} plant={plant} />)}
    {hero && draftGarden.slice(0, growth).map(plant => <Vine key={plant.anchor + '-draft'} plant={plant} />)}
    {foreground && <GardenVisitors />}
  </svg>;
});
