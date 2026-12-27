import {test,expect} from '@playwright/test';
// All API calls are intercepted. These tests NEVER contact Safrook production or a real database.
const base=()=>({game:{title:'Safrook QA Game',date:'2027-09-23',start:'22:00',end:'23:00',location:'QA Field',field:'Indoor',capacity:20,guestFee:15,priorityHours:2,registrationOpen:true},safrookMembers:[{name:'QA Member',pin:'1001',active:true,age:35,rating:2,position:'Defender'}],memberAvailability:{},guestRecords:[],announcements:[],games:[],memberWaitSince:{},gameArchive:[]});
test('guest registration updates dashboard and persists across reload',async({page})=>{
 let state=base();
 await page.route('**/api/state',async route=>{if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});state=route.request().postDataJSON();return route.fulfill({json:{ok:true},headers:{'x-safrook-revision':'qa-revision-2'}})});
 await page.route('**/api/guest-register',async route=>{const {name}=route.request().postDataJSON();const status=state.guestRecords.length+1<state.game.capacity?'confirmed':'waiting';state.guestRecords.push({name,status,registeredAt:Date.now()});return route.fulfill({json:{ok:true,status,state}})});
 await page.goto('/');await expect(page.locator('#gameTitle')).toHaveText('Safrook QA Game');
 await page.getByRole('button',{name:/Register to Play/}).click();await page.getByRole('button',{name:'Guest Registration'}).click();await page.locator('#guestName').fill('QA Guest');await page.locator('#guestPosition').selectOption('Midfielder');await page.getByRole('button',{name:'Register Guest'}).click();await expect(page.locator('#guestMsg')).toContainText('confirmed');await expect(page.locator('#guests')).toHaveText('1');
 await page.reload();await expect(page.locator('#guests')).toHaveText('1');
});
test('mobile layout shows game and registration',async({page,isMobile})=>{
 test.skip(!isMobile,'mobile project only');const state=base();await page.route('**/api/state',route=>route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}}));await page.goto('/');await expect(page.locator('#gameTitle')).toBeVisible();await page.getByRole('button',{name:/Register to Play/}).click();await expect(page.getByRole('button',{name:'Guest Registration'})).toBeVisible();
});

test('manual assignment and swapping keep published teams unchanged until republish',async({page})=>{
 let state=base();state.safrookMembers=[
 {name:'QA One',pin:'1001',active:true,age:35,rating:3,position:'Defender'},
 {name:'QA Two',pin:'1002',active:true,age:35,rating:3,position:'Midfielder'},
 {name:'QA Three',pin:'1003',active:true,age:35,rating:3,position:'Forward'},
 {name:'QA Four',pin:'1004',active:true,age:35,rating:3,position:'Goalkeeper'}];
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  state=route.request().postDataJSON();return route.fulfill({json:{ok:true},headers:{'x-safrook-revision':'qa-revision-2'}});
 });
 await page.goto('/');
 await expect(page.locator('#gameTitle')).toHaveText('Safrook QA Game');
 await page.evaluate(()=>{
  startManualTeams();
  manualAssignPlayer('QA One',0);manualAssignPlayer('QA Two',0);
  manualAssignPlayer('QA Three',1);manualAssignPlayer('QA Four',1);
 });
 await expect(page.locator('#manualTeamMessage')).toContainText('Draft updated');
 await page.evaluate(()=>publishTeams());
 await expect.poll(()=>page.locator('#publishMsg').textContent()).toContain('Teams published');
 const oldPublished=await page.locator('#publicTeams').textContent();
 await page.evaluate(()=>{
  document.getElementById('swapBlue').value='QA One';
  document.getElementById('swapRed').value='QA Three';
  manualSwapPlayers();
 });
 await expect(page.locator('#manualTeamMessage')).toContainText('swapped');
 expect(await page.locator('#publicTeams').textContent()).toBe(oldPublished);
 await page.evaluate(()=>publishTeams());
 await expect.poll(()=>page.locator('#publishMsg').textContent()).toContain('Teams published');
 expect(await page.locator('#publicTeams').textContent()).not.toBe(oldPublished);
});

test('dragging a player card between Blue and Red changes draft only',async({page,isMobile})=>{
 test.skip(isMobile,'Desktop pointer-drag regression test');
 let state=base();state.safrookMembers=[
 {name:'Drag One',pin:'1001',active:true,age:35,rating:3,position:'Defender'},
 {name:'Drag Two',pin:'1002',active:true,age:35,rating:3,position:'Midfielder'},
 {name:'Drag Three',pin:'1003',active:true,age:35,rating:3,position:'Forward'},
 {name:'Drag Four',pin:'1004',active:true,age:35,rating:3,position:'Goalkeeper'}];
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  state=route.request().postDataJSON();return route.fulfill({json:{ok:true},headers:{'x-safrook-revision':'qa-revision-2'}});
 });
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('teamsAdmin');startManualTeams();});
 const card=page.locator('.team-player-card[data-player-name="Drag One"]');
 const dest=page.locator('.team-dropzone[data-team-index="0"]');
 await card.scrollIntoViewIfNeeded();await dest.scrollIntoViewIfNeeded();
 const from=await card.boundingBox(),to=await dest.boundingBox();
 expect(from).toBeTruthy();expect(to).toBeTruthy();
 await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
 await page.mouse.down();await page.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:12});await page.mouse.up();
 console.log('DRAG_DIAGNOSTICS',await page.evaluate(()=>({assigned:generatedTeams.map(t=>t.map(p=>p.name)),teamDrag:!!teamDrag,viewport:[innerWidth,innerHeight],zones:[...document.querySelectorAll('.team-dropzone')].map(z=>({team:z.dataset.teamIndex,rect:[z.getBoundingClientRect().x,z.getBoundingClientRect().y,z.getBoundingClientRect().width,z.getBoundingClientRect().height]}))})));
 await expect(dest.locator('[data-player-name="Drag One"]')).toBeVisible();
 await expect(page.locator('#manualTeamMessage')).toContainText('Draft updated');
});

test('mobile touch pointer moves a player card into Blue draft',async({page,isMobile})=>{
 test.skip(!isMobile,'Mobile project only');
 const state=base();state.safrookMembers=[
  {name:'Touch One',pin:'1001',active:true,age:30,rating:3,position:'Defender'},
  {name:'Touch Two',pin:'1002',active:true,age:30,rating:3,position:'Midfielder'}];
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',route=>route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}}));
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('teamsAdmin');startManualTeams();});
 await page.locator('.team-player-card[data-player-name="Touch One"]').scrollIntoViewIfNeeded();
 await page.evaluate(()=>{
  const card=document.querySelector('.team-player-card[data-player-name="Touch One"]');
  const zone=document.querySelector('.team-dropzone[data-team-index="0"]');
  const a=card.getBoundingClientRect(),b=zone.getBoundingClientRect(),id=5;
  const emit=(target,type,x,y)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',isPrimary:true,clientX:x,clientY:y,buttons:type==='pointerup'?0:1}));
  emit(card,'pointerdown',a.left+8,a.top+8);
  emit(window,'pointermove',b.left+b.width/2,b.top+b.height/2);
  emit(window,'pointerup',b.left+b.width/2,b.top+b.height/2);
 });
 await expect(page.locator('.team-dropzone[data-team-index="0"] [data-player-name="Touch One"]')).toBeVisible();
 await expect(page.locator('#manualTeamMessage')).toContainText('Draft updated');
});

test('generated teams are directly draggable without a separate manual section',async({page})=>{
 const state=base();state.safrookMembers=[
  {name:'Inline One',pin:'1001',active:true,age:30,rating:3,position:'Defender'},
  {name:'Inline Two',pin:'1002',active:true,age:30,rating:3,position:'Midfielder'},
  {name:'Inline Three',pin:'1003',active:true,age:30,rating:3,position:'Forward'},
  {name:'Inline Four',pin:'1004',active:true,age:30,rating:3,position:'Goalkeeper'}];
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',route=>route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}}));
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('teamsAdmin');generateTeams();});
 await expect(page.locator('#generatedTeams .team-dropzone[data-team-index="0"]')).toBeVisible();
 await expect(page.locator('#generatedTeams .team-dropzone[data-team-index="1"]')).toBeVisible();
 await expect(page.locator('#manualTeamEditor')).toHaveCount(0);
 await expect(page.locator('#generatedTeams .team-player-card')).toHaveCount(4);
 const card=page.locator('#generatedTeams .team-dropzone[data-team-index="0"] .team-player-card').first();
 const name=await card.getAttribute('data-player-name');
 await card.scrollIntoViewIfNeeded();
 const dest=page.locator('#generatedTeams .team-dropzone[data-team-index="1"]');
 await dest.scrollIntoViewIfNeeded();
 const from=await card.boundingBox(),to=await dest.boundingBox();
 await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
 await page.mouse.down();await page.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:12});await page.mouse.up();
 await expect(dest.locator('.team-player-card[data-player-name="'+name+'"]')).toBeVisible();
 await expect(page.locator('#publicTeams')).toContainText('not available yet');
});

test('unpublish hides member team view, cancel preserves, republish restores without losing draft',async({page})=>{
 let state=base();state.safrookMembers=[
 {name:'Pub One',pin:'1001',active:true,age:35,rating:3,position:'Defender'},
 {name:'Pub Two',pin:'1002',active:true,age:35,rating:3,position:'Forward'}];
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  state=route.request().postDataJSON();return route.fulfill({json:{ok:true},headers:{'x-safrook-revision':'qa-revision-2'}});
 });
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('teamsAdmin');startManualTeams();manualAssignPlayer('Pub One',0);manualAssignPlayer('Pub Two',1);});
 await page.locator('button[onclick="publishTeams()"]').click();
 await expect(page.locator('#teamVisibilityStatus')).toContainText('visible');
 await expect(page.locator('#publicTeams')).toContainText('Pub One');
 page.once('dialog',dialog=>dialog.dismiss());
 await page.getByRole('button',{name:'Unpublish Teams'}).click();
 await expect(page.locator('#publicTeams')).toContainText('Pub One');
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Unpublish Teams'}).click();
 await expect(page.locator('#publicTeams')).toContainText('not available yet');
 await expect(page.locator('#republishTeamsBtn')).toBeEnabled();
 expect(state.teams.published).toBe(false);
 expect(state.teams.groups.flat().length).toBe(2);
 expect(state.teams.publishedGroups.flat().length).toBe(2);
 await page.reload();
 await page.evaluate(()=>show('teamsScreen'));
 await expect(page.locator('#publicTeams')).toContainText('not available yet');
 await page.evaluate(()=>{show('adminScreen');adminTab('teamsAdmin');});
 await page.getByRole('button',{name:'Republish Teams'}).click();
 await expect(page.locator('#publicTeams')).toContainText('Pub One');
 expect(state.teams.published).toBe(true);
});

test('announcement date displays Eastern publish date and legacy unknown correctly',async({page})=>{
 const state=base();state.announcements=[
  {title:'Past Notice',text:'Older item',publishedAt:'2026-10-21T22:30:00Z'},
  {title:'Legacy Notice',text:'Saved before timestamp fix',date:'Today'}
 ];
 await page.route('**/api/state',route=>route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}}));
 await page.goto('/');
 await page.evaluate(()=>{show('announcementsScreen');renderAnnouncements()});
 const content=await page.locator('#announcementList').innerText();
 expect(content).toContain('Oct 21, 2026');
 expect(content).toContain('Date unavailable');
 expect(content).not.toContain('Today');
});
test('new announcement gets a timestamp and edits retain original publish date',async({page})=>{
 let state=base();await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  state=route.request().postDataJSON();return route.fulfill({json:{ok:true},headers:{'x-safrook-revision':'qa-revision-2'}});
 });
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('newsAdmin');announcementTitle.value='New Notice';announcementText.value='Details';});
 await page.evaluate(()=>addAnnouncement());
 await expect.poll(()=>state.announcements.length).toBe(1);
 const first=state.announcements[0].publishedAt;expect(Number.isFinite(Date.parse(first))).toBe(true);
 await page.evaluate(()=>{editAnnouncement(0);announcementText.value='Updated details';});
 await page.evaluate(()=>addAnnouncement());
 await expect.poll(()=>state.announcements[0].text).toBe('Updated details');
 expect(state.announcements[0].publishedAt).toBe(first);
});

test('admin corrects legacy announcement date and preserves it across reload',async({page})=>{
 let state=base();state.announcements=[{title:'Legacy item',text:'Preserved',date:'Today'}];
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  state=route.request().postDataJSON();return route.fulfill({json:{ok:true},headers:{'x-safrook-revision':'qa-revision-2'}});
 });
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('newsAdmin');editAnnouncement(0);});
 await expect(page.locator('#announcementDate')).toHaveValue('');
 await page.locator('#announcementDate').fill('2026-10-21');
 await page.evaluate(()=>addAnnouncement());
 await expect.poll(()=>state.announcements[0].publishedDate).toBe('2026-10-21');
 expect(state.announcements[0].text).toBe('Preserved');
 await page.reload();
 await page.evaluate(()=>{show('announcementsScreen');renderAnnouncements()});
 await expect(page.locator('#announcementList')).toContainText('Oct 21, 2026');
 await expect(page.locator('#announcementList')).not.toContainText('Date unavailable');
});

test('capacity validation 409 lets admin retry without losing the verified session',async({page})=>{
 const state=base();let postAttempts=0;
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  postAttempts++;
  if(postAttempts===1)return route.fulfill({status:409,json:{error:'Capacity cannot be below confirmed members and protected guests; change attendance or increase capacity first.'}});
  return route.fulfill({json:{ok:true},headers:{'x-safrook-revision':'qa-revision-2'}});
 });
 await page.goto('/');
 await expect(page.locator('#gameTitle')).toHaveText('Safrook QA Game');
 const first=await page.evaluate(async()=>({saved:await saveLocal(),ready:serverReady,error:lastSaveError}));
 expect(first.saved).toBe(false);expect(first.ready).toBe(true);expect(first.error).toContain('Capacity cannot be below');
 expect(await page.evaluate(()=>document.getElementById('safrookSyncWarning')?.hidden??true)).toBe(true);
 const second=await page.evaluate(async()=>({saved:await saveLocal(),ready:serverReady,revision:serverRevision}));
 expect(second.saved).toBe(true);expect(second.ready).toBe(true);expect(second.revision).toBe('qa-revision-2');
 expect(postAttempts).toBe(2);
});
test('stale concurrent revision 409 still stops further admin writes',async({page})=>{
 const state=base();let writes=0;
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  writes++;return route.fulfill({status:409,json:{error:'Game changed in another browser. Refresh before making changes; nothing was saved.'}});
 });
 await page.goto('/');
 const first=await page.evaluate(async()=>({saved:await saveLocal(),ready:serverReady}));
 expect(first.saved).toBe(false);expect(first.ready).toBe(false);
 const second=await page.evaluate(async()=>({saved:await saveLocal(),error:lastSaveError}));
 expect(second.saved).toBe(false);expect(writes).toBe(1);
});

test('manual rollover archives the completed game and waitlists overflow without increasing capacity',async({page})=>{
 let state=base();state.game={...state.game,date:'2027-09-23',capacity:2};state.safrookMembers=[
 {name:'Rollover One',pin:'1001',active:true,age:35,rating:3,position:'Defender'},
 {name:'Rollover Two',pin:'1002',active:true,age:35,rating:3,position:'Midfielder'},
 {name:'Rollover Three',pin:'1003',active:true,age:35,rating:3,position:'Forward'},
 {name:'Rollover Four',pin:'1004',active:true,age:35,rating:3,position:'Goalkeeper'}];
 state.memberAvailability={'Rollover Two':false};
 state.guestRecords=[{name:'QA Guest',position:'Forward',status:'confirmed',paid:true,registeredAt:10000}];
 const originalDate=state.game.date;
 let writes=0;
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  writes++;state=route.request().postDataJSON();return route.fulfill({json:{ok:true},headers:{'x-safrook-revision':'qa-revision-2'}});
 });
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('gameAdmin');});
 page.once('dialog',dialog=>{expect(dialog.message()).toContain('2 member(s) will begin on the waiting list');dialog.accept()});
 await page.getByRole('button',{name:/Create Next Game & Archive Current/}).click();
 await expect(page.locator('#gameAdminMsg')).toContainText('Game archived');
 expect(writes).toBe(1);
 expect(state.game.date).toBe('2027-09-30');
 expect(state.game.capacity).toBe(2);
 expect(state.gameArchive).toHaveLength(1);
 expect(state.gameArchive[0].gameKey).toContain(originalDate);
 expect(state.gameArchive[0].memberAvailability['Rollover Two']).toBe(false);
 expect(state.gameArchive[0].guestRecords[0].paid).toBe(true);
 expect(state.guestRecords).toHaveLength(0);
 expect(Object.values(state.memberAvailability).filter(v=>v==='waiting')).toHaveLength(2);
 expect(state.memberAvailability['Rollover Three']).toBe('waiting');
 expect(state.memberAvailability['Rollover Four']).toBe('waiting');
 expect(Object.keys(state.memberWaitSince)).toHaveLength(2);
 await page.reload();
 await expect(page.locator('#gameTitle')).toHaveText('Safrook QA Game');
 expect((await page.locator('#date').textContent())).toContain('Sep 30');
});
test('rollover cancellation and failed server save preserve current game and archive',async({page})=>{
 let state=base();state.game={...state.game,date:'2027-09-23',capacity:2};
 state.safrookMembers=[...state.safrookMembers,{name:'Extra One',pin:'1002',active:true},{name:'Extra Two',pin:'1003',active:true}];
 let writes=0;
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  writes++;return route.fulfill({status:409,json:{error:'Game changed in another browser. Refresh before making changes; nothing was saved.'}});
 });
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('gameAdmin')});
 page.once('dialog',dialog=>dialog.dismiss());
 await page.getByRole('button',{name:/Create Next Game & Archive Current/}).click();
 expect(writes).toBe(0);expect(state.gameArchive).toHaveLength(0);
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:/Create Next Game & Archive Current/}).click();
 await expect(page.locator('#gameAdminMsg')).toContainText('NOT saved');
 expect(writes).toBe(1);
 expect(await page.evaluate(()=>game.date)).toBe('2027-09-23');
 expect(await page.evaluate(()=>gameArchive.length)).toBe(0);
 expect(state.gameArchive).toHaveLength(0);
});
test('next weekly game date skips elapsed weeks and validates invalid dates',async({page})=>{
 let state=base();
 await page.route('**/api/state',route=>route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}}));
 await page.goto('/');
 expect(await page.evaluate(()=>nextWeeklyGameDate('2026-09-19',new Date('2026-12-15T15:00:00Z')))).toBe('2026-12-19');
 expect(await page.evaluate(()=>nextWeeklyGameDate('2026-13-19',new Date('2026-12-15T15:00:00Z')))).toBeNull();
});

test('archived current game can advance safely without duplicating archived records',async({page})=>{
 // Freeze the browser date so this historical rollover regression is not calendar-dependent.
 await page.clock.install({time:new Date('2026-12-16T04:30:00Z')});
 let state=base();
 state.game={...state.game,date:'2026-12-08',start:'22:00',end:'23:00',capacity:2};
 state.safrookMembers=[
  {name:'Archived One',pin:'1001',active:true,age:30,position:'Defender',rating:3},
  {name:'Archived Two',pin:'1002',active:true,age:30,position:'Midfielder',rating:3},
  {name:'Archived Three',pin:'1003',active:true,age:30,position:'Forward',rating:3}
 ];
 state.memberAvailability={'Archived Three':false};
 state.guestRecords=[{name:'Guest Paid',position:'Forward',status:'confirmed',paid:true,registeredAt:100}];
 state.gameArchive=[{gameKey:'2026-12-08|22:00',date:'2026-12-08',start:'22:00',status:'completed',
  guestRecords:[{name:'Older Guest',paid:true}],archivedAt:456}];
 const oldArchive=structuredClone(state.gameArchive[0]);
 let writes=0;
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  writes++;state=route.request().postDataJSON();
  return route.fulfill({json:{ok:true},headers:{'x-safrook-revision':'qa-revision-2'}});
 });
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('gameAdmin')});
 await expect(page.locator('#gameAdminMsg')).toContainText('already archived');
 page.once('dialog',dialog=>{
  expect(dialog.message()).toContain('already archived');
  expect(dialog.message()).toContain('2026-12-22');
  dialog.accept();
 });
 await page.getByRole('button',{name:/Create Next Game & Archive Current/}).click();
 await expect(page.locator('#gameAdminMsg')).toContainText('Next game created');
 expect(writes).toBe(1);
 expect(state.game.date).toBe('2026-12-22');
 expect(state.gameArchive).toHaveLength(1);
 for(const [key,value] of Object.entries(oldArchive))expect(state.gameArchive[0][key]).toEqual(value);
 expect(state.gameArchive[0].rolloverRecovery).toHaveLength(1);
 expect(state.gameArchive[0].rolloverRecovery[0].guestRecords[0].paid).toBe(true);
 expect(state.gameArchive[0].rolloverRecovery[0].memberAvailability['Archived Three']).toBe(false);
 expect(state.guestRecords).toHaveLength(0);
 expect(state.game.capacity).toBe(2);
 expect(Object.values(state.memberAvailability).filter(v=>v==='waiting')).toHaveLength(1);
 await page.reload();
 expect(await page.evaluate(()=>game.date)).toBe('2026-12-22');
 expect(await page.evaluate(()=>gameArchive.length)).toBe(1);
});
test('cancelled or rejected already-archived recovery does not modify database',async({page})=>{
 let state=base();
 state.game={...state.game,date:'2026-12-08',start:'22:00',capacity:2};
 state.safrookMembers=[...state.safrookMembers,{name:'Another member',pin:'1002',active:true}];
 state.gameArchive=[{gameKey:'2026-12-08|22:00',archivedAt:123,guestRecords:[{name:'Old Guest',paid:true}]}];
 let writes=0;
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}});
  writes++;
  return route.fulfill({status:409,json:{error:'Game changed in another browser. Refresh before making changes; nothing was saved.'}});
 });
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('gameAdmin')});
 page.once('dialog',dialog=>dialog.dismiss());
 await page.getByRole('button',{name:/Create Next Game & Archive Current/}).click();
 expect(writes).toBe(0);
 expect(await page.evaluate(()=>game.date)).toBe('2026-12-08');
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:/Create Next Game & Archive Current/}).click();
 await expect(page.locator('#gameAdminMsg')).toContainText('NOT saved');
 expect(writes).toBe(1);
 expect(state.game.date).toBe('2026-12-08');
 expect(state.gameArchive).toHaveLength(1);
 expect(state.gameArchive[0].rolloverRecovery).toBeUndefined();
 expect(await page.evaluate(()=>game.date)).toBe('2026-12-08');
 expect(await page.evaluate(()=>gameArchive.length)).toBe(1);
});
test('weekly rollover skips today if game kickoff has already passed in Eastern Time',async({page})=>{
 const state=base();
 await page.route('**/api/state',route=>route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}}));
 await page.goto('/');
 const cases=await page.evaluate(()=>({
  before:nextWeeklyGameDate('2026-12-08',new Date('2026-12-16T02:30:00Z'),'22:00'),
  after:nextWeeklyGameDate('2026-12-08',new Date('2026-12-16T04:30:00Z'),'22:00')
 }));
 expect(cases.before).toBe('2026-12-15');
 expect(cases.after).toBe('2026-12-22');
});

test('admin sees review warning when member returns and displaces published guest, public teams stay unchanged',async({page})=>{
 let state=base();
 state.game={...state.game,capacity:2,priorityHours:4};
 state.safrookMembers=[
  {name:'Review Member A',pin:'1001',active:true,age:30,rating:3,position:'Defender'},
  {name:'Review Member B',pin:'1002',active:true,age:30,rating:3,position:'Midfielder'}
 ];
 state.memberAvailability={'Review Member B':false};
 state.guestRecords=[{name:'Review Guest',position:'Forward',status:'confirmed',registeredAt:1000,confirmedAt:2000,paid:true}];
 const published=[
  [{name:'Review Member A',position:'Defender',age:30,rating:3,type:'Safrook Member'}],
  [{name:'Review Guest',position:'Forward',age:30,rating:2,type:'Guest'}]
 ];
 state.teams={groups:structuredClone(published),publishedGroups:structuredClone(published),published:true,count:2,conditions:[]};
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',route=>route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}}));
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('teamsAdmin');});
 await expect(page.locator('#teamAttendanceReview')).toBeHidden();
 expect(await page.evaluate(()=>publishedAttendanceDifference())).toEqual({added:[],removed:[]});
 state.memberAvailability['Review Member B']=true;
 state.guestRecords[0].status='waiting';
 await page.reload();
 await page.evaluate(()=>{show('adminScreen');adminTab('teamsAdmin');});
 const warning=page.locator('#teamAttendanceReview');
 await expect(warning).toBeVisible();
 await expect(warning).toContainText('Newly confirmed: Review Member B');
 await expect(warning).toContainText('No longer confirmed: Review Guest');
 await expect(warning).toContainText('published teams are unchanged');
 expect(await page.evaluate(()=>teamsPublished)).toBe(true);
 expect(await page.evaluate(()=>publishedTeams.flat().map(p=>p.name))).toEqual(['Review Member A','Review Guest']);
 await page.evaluate(()=>{show('teamsScreen')});
 await expect(page.locator('#publicTeams')).toContainText('Review Guest');
 await expect(page.locator('#publicTeams')).not.toContainText('Review Member B');
 await page.evaluate(()=>{show('adminScreen');adminTab('teamsAdmin');});
 await page.getByRole('button',{name:/Publish Teams/}).click();
 await expect(page.locator('#publishMsg')).toContainText('Every confirmed player must appear exactly once');
 expect(await page.evaluate(()=>teamsPublished)).toBe(true);
});
test('unpublished team selection does not show stale-roster warning',async({page})=>{
 const state=base();
 state.safrookMembers=[{name:'Only Member',pin:'1001',active:true,position:'Defender'}];
 state.teams={groups:[[{name:'Stale Player',type:'Guest'}],[]],publishedGroups:[[{name:'Stale Player',type:'Guest'}],[]],published:false,count:2,conditions:[]};
 await page.addInitScript(()=>sessionStorage.setItem('safrook_admin_token','qa-token'));
 await page.route('**/api/state',route=>route.fulfill({json:state,headers:{'x-safrook-revision':'qa-revision-1'}}));
 await page.goto('/');
 await page.evaluate(()=>{show('adminScreen');adminTab('teamsAdmin')});
 await expect(page.locator('#teamAttendanceReview')).toBeHidden();
 expect(await page.evaluate(()=>publishedAttendanceDifference())).toEqual({added:[],removed:[]});
});
