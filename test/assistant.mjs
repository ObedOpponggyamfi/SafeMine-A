import fs from 'fs';
const T=`veh|bus nearly knocked a man down at the main gate
veh|articulated dump truck slid backwards on the ramp
veh|two pickups scraped each other in the parking lot
veh|water bowser moved off while the attendant was still behind it
veh|truck was carrying passengers in the bucket
height|boilermaker was standing on the top rail of the walkway to reach a bolt
height|scaffold planks were not tied and one flipped up
height|electrician was seen on the roof sheet without fall protection
slip|cook skidded on spilled palm oil and hurt her knee
slip|extension lead stretched across the office doorway
slip|he missed the last step coming down from the truck cab
ground|big boulder is hanging above the drill rig
ground|the bench edge gave way after heavy rains
ground|survey team saw the highwall bulging
struck|a hammer dropped from level 2 and just missed the cleaner
struck|gate swung in the wind and trapped his fingers
struck|stone thrown up by the tyre broke the guard's helmet visor
elec|generator cable was cut and lying in a pool of water
elec|worker got shocked when he plugged in the grinder
elec|high voltage room was found unlocked
chem|sodium cyanide briquettes scattered on the floor
chem|laboratory technician inhaled acid fumes
chem|eyewash station near reagents has no water
fire|dry grass near the fuel farm started burning
fire|battery charger overheated and gave off smoke
fire|petrol kept in a plastic container in the workshop
blast|drill hole still had an unfired detonator
blast|flyrock broke the windscreen of a parked car
lift|webbing sling with a cut was used to raise the gearbox
lift|crane boom passed over people working
energy|valve was opened while the mechanic still had his hand in the pipe
energy|no padlock on the breaker during mill reline
energy|jacked up truck dropped because no stands were used
machine|conveyor started when a cleaner was beside the rollers
machine|screen drive coupling has no cover
machine|glove got pulled into the drill press
confined|carbon monoxide built up in the manhole
confined|two contractors climbed into the leach tank with no permit
health|crew working since dawn without drinking water in high temperature
health|assay lab is dusty and staff are not wearing masks
health|security officer tested positive for alcohol
manual|cut on forearm from a sharp edge while carrying roofing sheets
manual|pulled a muscle while pushing a wheelbarrow of concrete
env|diesel leaked from the storage tank into the ground
env|dead fish found downstream of the discharge point
env|used oil poured into the bush
env|return water pipeline burst at midnight
other|scorpion found in the change room
other|drivers have not done site induction
other|perimeter fence is broken near the village`.split('\n').map(l=>l.split('|'));
const src=['core','lib','brain'].map(f=>fs.readFileSync(new URL('../www/',import.meta.url).pathname+f+'.js','utf8')).join('\n');
globalThis.window={};
const f=new Function('T',src+`;Store.TYPES.forEach(t=>Store.all[t]=[]);let a=0,b=0,quiet=0,shown=0,shownOk=0;for(const [k,s] of T){const G=Brain.guess(s),i=G.findIndex(g=>g.k===k);if(i===0)a++;if(i>=0&&i<3)b++;const S=Brain.suggest(s);if(S.length){shown++;if(S.some(x=>x.k===k))shownOk++;}if(i!==0)console.log(k,'<-',G.slice(0,3).map(g=>g.k+' '+g.p.toFixed(2)).join(', '),'|',s)}console.log('first',a,'/',T.length,'top3',b,'suggested',shown,'contains right',shownOk)`);f(T);
