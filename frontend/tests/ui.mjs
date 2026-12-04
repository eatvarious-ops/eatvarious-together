import assert from 'node:assert/strict';
import fs from 'node:fs';
import {catalog,mockFetch} from './account-api.mjs';
import { FixtureRealtimeSocket } from './realtime-socket.mjs';
import {JSDOM,VirtualConsole} from 'jsdom';
import {within,fireEvent} from '@testing-library/dom';
const errors=[];const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));vc.on('error',e=>errors.push(String(e)));
let nextReportResponse = "fail";
let failLogout = false;
let failedLogoutRequests = 0;
const reportPosts = [];
const failedReads = new Set();
const emptyReads = new Set();
let photoUploads = 0;
async function fetchWithReportFailures(input, init) {
  const url = new URL(input.url || input);
  if (failLogout && url.pathname === "/auth/v1/logout") {
    failedLogoutRequests++;
    return Response.json({ message: "temporary failure" }, { status: 503 });
  }
  if (url.pathname.startsWith('/rest/v1/') && (init?.method || 'GET') === 'GET') {
    const table = url.pathname.split('/').at(-1);
    if (failedReads.has(table)) return Response.json({message:'temporary lookup failure'}, {
      status:503, headers:{'Retry-After':'0'},
    });
    if (emptyReads.has(table)) return Response.json([]);
  }
  if (url.pathname.startsWith("/storage/v1/object/evidence/") && init?.method === "POST") {
    photoUploads++;
    return Response.json({ Key: url.pathname.split("/object/").at(-1) }, { status: 200 });
  }
  if (url.pathname === "/rest/v1/reports" && init?.method === "POST") {
    reportPosts.push(JSON.parse(init.body));
    if (nextReportResponse === "fail") {
      nextReportResponse = "lost";
      return Response.json({ message: "temporary failure" }, { status: 503 });
    }
    if (nextReportResponse === "lost") {
      nextReportResponse = "";
      await mockFetch(input, init);
      return Response.json({ message: "response lost" }, { status: 503 });
    }
  }
  return mockFetch(input, init);
}
const html=fs.readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8').replace(/window\.ITDA_CONFIG=[^<]+/, 'window.ITDA_CONFIG={"supabaseUrl":"https://itda-test.supabase.co","supabaseAnonKey":"test-public"}');
function render(url, {local = {}, session = {}, console = vc, socket = FixtureRealtimeSocket} = {}) {
 return new JSDOM(html,{url,runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:console,beforeParse(w){
 Object.assign(w,{structuredClone,ResizeObserver:class {observe(){}disconnect(){}},scrollTo:()=>{},TextDecoder,TextEncoder,Response,Request,Headers,fetch:fetchWithReportFailures,WebSocket:socket});
 for (const [key, value] of Object.entries({'itda.lang':'ko', ...local})) w.localStorage.setItem(key, value);
 for (const [key, value] of Object.entries(session)) w.sessionStorage.setItem(key, value);
 }}).window;
}
const w=render('http://localhost/');
const d=w.document,ui=within(d.body),sleep=()=>new Promise(r=>setTimeout(r,50));
async function wait(fn){for(let i=0;i<50;i++){try{const val=fn();if(val)return val}catch{}await sleep()}throw new Error('Timed out: '+fn+'\n'+errors.join('\n')+'\n'+d.body.textContent.slice(-2000))}
const btn=(n)=>ui.getByRole('button',{name:n,exact:true});
async function click(el){fireEvent.click(el);await sleep()}
const count=()=>d.querySelectorAll('.result').length;
await wait(()=>count()===6);
const search = ui.getByLabelText('검색어');
for (const location of ['인문대학', 'HUMANITIES AREA']) {
  fireEvent.change(search, { target: { value: location } });
  fireEvent.submit(search.form);
  await wait(() => count() === 1);
  assert.match(d.querySelector('.result').textContent, /초록한끼/);
  assert.equal(d.querySelectorAll('.itda-map-pin').length, 1);
}
await click(btn('검색 지우기'));
await click(btn('식재료 조건 선택'));await click(ui.getByRole('checkbox',{name:'돼지고기 없음'}));await click(ui.getByRole('checkbox',{name:'해산물 없음'}));
assert.equal(count(), 6);
await click(btn('결과 보기'));
assert.ok(count()<6&&count()>0);assert.ok(![...d.querySelectorAll('.result')].some(x=>x.textContent.includes('한칸 샌드')));assert.equal(d.querySelectorAll('.itda-map-pin').length,count());
await click(btn('식재료 조건 선택'));await click(btn('초기화'));await click(btn('결과 보기'));
await click(d.querySelector('.itda-map-pin[aria-label="초록한끼"]'));
const restaurant = d.querySelector('.result[aria-current=true]');
assert.match(restaurant.textContent,/초록한끼/);
await click(restaurant);
const detail = within(ui.getByRole('main', {name: '식당 정보'}));
const gardenMenu = detail.getByRole('button', {name: /가든 채소 보울/});
const chickenMenu = detail.getByRole('button', {name: /레몬 치킨 보울/});
assert.match(gardenMenu.textContent, /Garden vegetable bowl/);
assert.match(gardenMenu.textContent, /고기 없음/);
const chickenTags = chickenMenu.querySelector('.catalogMenuMeta:last-child').textContent.split(' · ');
assert.ok(!chickenTags.includes('고기 없음') && !chickenTags.includes('해산물 없음'));
await wait(() => gardenMenu.querySelector('img'));
assert.equal(chickenMenu.querySelector('img'), null);
assert.match(d.querySelector('.catalogRestaurantFacts').textContent, /전화번호정보 없음/);
await click(gardenMenu);
assert.ok(ui.getByText('고기 없음', {exact: true}));
await click(btn('뒤로'));
await click(btn('메뉴 추가'));await click(btn('회원가입'));
const form=()=>within(d.querySelector('.accountPane form'));
const fill=(index,value)=>fireEvent.change(d.querySelectorAll('.accountPane input')[index],{target:{value}});
const submit=async name=>{await click(form().getByRole('button',{name,exact:true}));};
assert.ok(form().getByRole('heading',{name:'회원가입',exact:true}));
fill(0,'student');fill(1,'fixture-student');fill(2,'typo');await submit('가입하기');assert.match(d.body.textContent,/일치하지 않아요/);
assert.equal(d.querySelector('.accountPane input[aria-invalid=true]').autocomplete,'new-password');
await click(btn('비밀번호 표시'));assert.equal(d.querySelectorAll('.accountPane input')[1].type,'text');
await click(btn('비밀번호 숨기기'));assert.equal(d.querySelectorAll('.accountPane input')[1].type,'password');
fill(2,'fixture-student');await submit('가입하기');
assert.equal(form().getByRole('status').textContent,'계정이 만들어졌어요. 비밀번호를 입력해 로그인하세요.');
fill(1,'fixture-wrong');await submit('로그인');assert.match(d.body.textContent,/아이디 또는 비밀번호를 확인/);
await click(btn('운영진 로그인'));
assert.equal(form().queryByRole('button',{name:'Google로 로그인'}), null);
fill(1,'fixture-student');await submit('로그인');
assert.match(form().getByRole('alert').textContent, /운영진 계정으로 로그인/);
assert.equal(w.localStorage.getItem('sb-itda-test-auth-token'), null);
await click(btn('학생 로그인'));
fill(1,'fixture-student');await submit('로그인');
let input=ui.getByLabelText('한글 이름 (필수)');fireEvent.change(input,{target:{value:'테스트 메뉴'}});
const ingredient = (key, state) => d.querySelector('input[name="ingredient-' + key + '"][value="' + state + '"]');
const unknownMeat = ui.getByRole('checkbox', {name: '고기가 들어갔지만 종류는 몰라요'});
assert.ok(ingredient('beef', 'unknown').checked);
await click(unknownMeat);
assert.ok(unknownMeat.checked);
await click(btn('메뉴 추가 제보하기'));
assert.match(d.body.textContent, /확인 방법을 선택해주세요/);
await click(ingredient('beef', 'yes'));
await click(ingredient('pork', 'no'));
await click(ingredient('chicken', 'yes'));
assert.ok(ingredient('beef', 'yes').checked && ingredient('pork', 'no').checked && ingredient('chicken', 'yes').checked);
assert.ok(!unknownMeat.checked);
await click(btn('메뉴 추가 제보하기'));assert.match(d.body.textContent,/확인 방법을 선택해주세요/);
const method=ui.getByLabelText('정보 수집 경로',{exact:true});
const memo=ui.getByLabelText('메모 (선택)',{exact:true});
const file=d.querySelector('.contributionForm input[type=file]');
assert.equal(file.multiple,false);
fireEvent.change(method,{target:{value:'staff'}});
fireEvent.change(memo,{target:{value:'실패 후에도 유지되는 메모'}});
fireEvent.change(file,{target:{files:[new w.File(['test'],'evidence.png',{type:'image/png'})]}});
await click(btn('메뉴 추가 제보하기'));
await wait(()=>d.body.textContent.includes('제보를 제출하지 못했습니다.'));
assert.equal(input.value,'테스트 메뉴');
assert.equal(method.value,'staff');
assert.equal(memo.value,'실패 후에도 유지되는 메모');
assert.equal(d.querySelector('.reportPhotoSelected').title,'evidence.png');
assert.equal(catalog.reports.length,0);
await click(btn('메뉴 추가 제보하기'));
await wait(()=>d.querySelector('.receiptScreen h1')?.textContent.includes('제보를 접수했어요'));
assert.equal(catalog.reports.length,1);
assert.equal(reportPosts.length,2);
assert.equal(reportPosts[0].id,reportPosts[1].id);
assert.equal(photoUploads,1);
assert.match(d.querySelector('.receiptFacts').textContent,/테스트 메뉴.*검토 대기/);
assert.match(d.querySelector('.receiptDetails').textContent,/돼지고기 · 미포함.*소고기 · 포함.*사진 · 1장 첨부/);
assert.doesNotMatch(d.querySelector('.receiptDetails').textContent,/실패 후에도 유지되는 메모/);
await click(btn('내 제보 보기'));
const firstRow = await wait(()=>d.querySelector('.reportRow'));
assert.match(firstRow.textContent,/검토 대기/);
assert.equal(firstRow.getAttribute('aria-current'), 'true');
const db=catalog;
assert.equal(db.menus.length,14);
const original=db.reports.at(-1);
const openReport=async (id)=>click(await wait(()=>[...d.querySelectorAll('.reportRow')].find(row=>row.textContent.includes(id))));
const dialog=()=>within(d.querySelector('[role=dialog]'));
const pickField=async (key)=>click(d.querySelector(`[data-field="${key}"] input`));
const outcome=key=>d.querySelector(`[data-field="${key}"] [data-outcome]`)?.dataset.outcome;
const closeReport=async ()=>click(dialog().getByRole('button',{name:'닫기',exact:true}));
const login=async (id,password)=>{
  await click(btn('내 계정'));await click(btn('로그아웃'));await click(btn('로그인'));
  fill(0,id);fill(1,password);await submit('로그인');
  if (id === 'reviewer') {
    assert.match(form().getByRole('alert').textContent, /학생 계정으로 로그인/);
    assert.equal(w.localStorage.getItem('sb-itda-test-auth-token'), null);
    await click(btn('운영진 로그인'));
    fill(1,password);await submit('로그인');
  }
  await click(btn('내 제보'));
};
await login('reviewer','fixture-reviewer');
await click(btn('제보 관리'));
assert.match(d.querySelector('.reportRow').textContent, /제보자 · student/);
await openReport('테스트 메뉴');
assert.ok(d.querySelector('[data-field=ko] input').disabled);
for (const key of ['beef','chicken','photo']) await pickField(key);
await click(btn('선택 항목 승인'));
await wait(()=>outcome('ko')==='applied');
assert.equal(db.menus.length,15);
const {pork, beef, chicken, other} = db.menus.at(-1).ingredients;
assert.deepEqual([pork, beef, chicken, other], ['unknown', 'yes', 'yes', 'unknown']);
assert.equal(db.reports.at(-1).memo, '실패 후에도 유지되는 메모');
assert.equal(db.reports.at(-1).status,'approved');
await closeReport();
const restaurantReports = [
  { ko:'주소 확인 식당', address:'관악로 1 63동', lat:37.459269, lng:126.950551 },
  { ko:'기존 식당 제보', lat:37.46, lng:126.95 },
];
for (const [index, changes] of restaurantReports.entries()) {
  const id = `restaurant-review-${index}`;
  db.reports.push({id, rid:id, type:'restaurant', title:changes.ko, changes,
    uid:original.uid, author:original.author, status:'pending', created_at:original.created_at});
}
fireEvent(w,new w.Event('storage'));
for (const changes of restaurantReports) {
  await openReport(changes.ko);
  const table = within(dialog().getByRole('table'));
  assert.ok(table.getByText(changes.address || '입력된 주소 없음'));
  assert.doesNotMatch(dialog().getByRole('table').textContent,/위도|경도|37\.45|126\.95/);
  if (changes.address) {
    const address = table.getByRole('checkbox',{name:'주소'});
    if (!address.checked) await click(address);
  }
  await click(btn('선택 항목 승인'));
  await wait(()=>outcome('location')==='applied');
  const saved = db.restaurants.find(row=>row.ko===changes.ko);
  assert.equal(saved.lat,changes.lat);
  assert.equal(saved.lng,changes.lng);
  assert.equal(saved.address,changes.address);
  await closeReport();
}
const menu=db.menus.at(-1);
const base={uid:original.uid, author:original.author, rid:menu.rid, mid:menu.id,
  type:'edit', created_at:'2026-12-02T00:00:00Z', status:'pending'};
db.reports.push(
  {...base,id:'weak',title:'부분 승인 검증',method:'self',changes:{egg:'no',dairy:'no'}},
  {...base,id:'strong',title:'반려 사유 검증',method:'staff',changes:{dairy:'yes'}},
);
fireEvent(w,new w.Event('storage'));
await openReport('부분 승인 검증');
assert.ok(btn('선택 항목 승인').disabled);
await pickField('egg');await pickField('dairy');
await click(btn('선택 항목 승인'));
await wait(()=>outcome('dairy')==='excluded');
assert.equal(outcome('egg'),'applied');
assert.equal(menu.ingredients.egg,'no');
assert.equal(menu.ingredients.dairy,'unknown');
await closeReport();
await openReport('반려 사유 검증');await click(btn('반려'));
assert.ok(btn('반려하기').disabled);
await click(dialog().getByRole('radio',{name:'기타',exact:true}));
assert.ok(btn('반려하기').disabled);
fireEvent.change(dialog().getByRole('textbox'),{target:{value:'근거 날짜를 확인해 주세요.'}});
await click(btn('반려하기'));
await wait(()=>d.querySelector('.sheetOutcome.rejected'));
assert.match(d.querySelector('.sheetOutcome.rejected').textContent,/근거 날짜를 확인해 주세요.*처리 일시/);
await closeReport();
await login('student','fixture-student');
await openReport('부분 승인 검증');
assert.equal(outcome('egg'),'applied');
assert.equal(outcome('dairy'),'excluded');
assert.equal(d.querySelector('[data-field] input'),null);
await click(btn('반영된 정보 보기'));
await wait(()=>d.querySelector('.catalogIngredients'));
assert.match(d.querySelector('.catalogIngredients').textContent,/계란미포함.*유제품미확인/);
await click(btn('식당 찾기'));
fireEvent.change(ui.getByLabelText('검색어'),{target:{value:'테스트'}});
await wait(()=>count()===1);
assert.match(d.querySelector('.result').textContent,/초록한끼.*테스트 메뉴/);
assert.doesNotMatch(d.querySelector('.result').textContent,/가든 채소 보울/);
await click(btn('Switch to English'));assert.equal(w.localStorage.getItem('itda.lang'),'en');assert.ok(ui.getByRole('heading',{name:'Campus food finder.'}));assert.deepEqual(errors,[]);
console.log('PASS: search/filters, login and report retry, review/rejection, persisted partial approval in My reports and public menu, language preference');
w.close();

const origin = 'http://localhost/';
const navigation = new VirtualConsole();
let redirected = false;
navigation.on('jsdomError', error => {
  if (error.type === 'not-implemented' && error.message.includes('navigation')) redirected = true;
  else errors.push(error.message);
});
const start = render(origin + '#page=restaurant&id=leaf', {console:navigation});
const startUi = within(start.document.body);
fireEvent.click(await wait(() => startUi.getByRole('button',{name:'메뉴 추가',exact:true})));
fireEvent.click(await wait(() => startUi.getByRole('button',{name:'Google로 로그인',exact:true})));
await wait(() => redirected);
const session = Object.fromEntries(Object.entries(start.sessionStorage));
const local = Object.fromEntries(Object.entries(start.localStorage));
assert.ok(Object.keys(local).some(key => key.includes('code-verifier')));
assert.ok(session['itda.google-login-return']);
start.close();

for (const callback of ['#error=access_denied', '?code=invalid-code']) {
  const failed = render(origin + callback, {session, local});
  const failedUi = within(failed.document.body);
  await wait(() => failedUi.getByRole('alert').textContent.includes('Google 로그인'));
  assert.match(failed.location.hash, /page=restaurant&id=leaf/);
  assert.equal(failed.location.search, '');
  assert.equal(failed.sessionStorage.getItem('itda.google-login-return'), null);
  failed.close();
}

const returned = render(origin + '?code=test-google-code', {session, local});
const returnedUi = within(returned.document.body);
const menuName = await wait(() => returnedUi.getByLabelText('한글 이름 (필수)'));
assert.equal(returned.location.search, '');
assert.equal(returned.sessionStorage.getItem('itda.google-login-return'), null);
assert.equal(returnedUi.queryByRole('button',{name:'제보 관리'}), null);
fireEvent.change(menuName,{target:{value:'Google 계정 제보'}});
failedReads.add('menus');
fireEvent(returned,new returned.Event('storage'));
await wait(() => returnedUi.getByRole('alert').textContent.includes('목록을 불러오는 데 실패했습니다.'));
assert.equal(returnedUi.getByLabelText('한글 이름 (필수)').value, 'Google 계정 제보');
failedReads.clear();
await click(returnedUi.getByRole('button',{name:'다시 시도',exact:true}));
await wait(() => returnedUi.queryByRole('alert') === null);
fireEvent.click(returnedUi.getByRole('button',{name:'메뉴 추가 제보하기'}));
await wait(() => returned.document.querySelector('.receiptScreen h1'));
const googleReport = catalog.reports.find(report => report.changes.ko === 'Google 계정 제보');
assert.equal(googleReport.author, 'Google Student');
assert.equal(googleReport.status, 'pending');
const storedSession = Object.fromEntries(Object.entries(returned.localStorage));
returned.close();

const locationForm = render(origin + '#page=form&type=restaurant', {local:storedSession});
const locationUi = within(locationForm.document.body);
const locationSearch = await wait(() => locationUi.getByLabelText('위치 검색'));
const findLocation = () => locationUi.getByRole('button', {name:'위치 찾기'});
const addressInput = locationUi.getByLabelText('주소 또는 건물');
const postCount = reportPosts.length;
assert.ok(findLocation().disabled);
fireEvent.change(locationUi.getByLabelText('한글 이름 (필수)'), {target:{value:'위치 검색 제보 테스트'}});
fireEvent.change(locationSearch, {target:{value:'검색 장애'}});
fireEvent.click(findLocation());
await wait(() => locationUi.getByRole('alert').textContent.includes('위치를 검색하지 못했어요'));
fireEvent.change(locationSearch, {target:{value:'결과 없음'}});
fireEvent.click(findLocation());
await wait(() => locationUi.getByText(/학내 검색 결과가 없어요/));
const manualMap = locationUi.getByLabelText(/지도에서 위치 선택/);
assert.equal(locationForm.document.querySelector('.itda-picked'), null);
fireEvent.keyDown(manualMap, {key:'Enter'});
await wait(() => locationForm.document.querySelector('.itda-picked'));
fireEvent.change(locationSearch, {target:{value:'220동'}});
assert.equal(fireEvent.keyDown(locationSearch, {key:'Enter', isComposing:true}), true);
assert.equal(fireEvent.keyDown(locationSearch, {key:'Enter'}), false);
const locationResult = await wait(() => locationUi.getByRole('button', {name:/테스트 카페 서울대점/}));
assert.equal(reportPosts.length, postCount);
fireEvent.click(locationResult);
await wait(() => locationForm.document.querySelector('.itda-picked'));
assert.equal(addressInput.value, '관악로 1 301동');
fireEvent.change(addressInput, {target:{value:'301동 1층'}});
fireEvent.click(locationResult);
assert.equal(addressInput.value, '301동 1층');
fireEvent.click(locationUi.getByRole('button', {name:'식당 추가 제보하기'}));
await wait(() => locationForm.document.querySelector('.receiptScreen h1'));
assert.equal(reportPosts.length, postCount + 1);
assert.deepEqual(reportPosts.at(-1).changes, {
  ko:'위치 검색 제보 테스트', address:'301동 1층', lat:37.452, lng:126.952,
});
locationForm.close();
console.log('PASS: signed-in restaurant location search, keyboard submission, no matches, retry and saved coordinates');

const reloaded = render(origin + '#page=my', {local:storedSession});
const reloadedUi = within(reloaded.document.body);
await wait(() => reloadedUi.getByRole('button',{name:/Google 계정 제보/}));
failLogout = true;
fireEvent.click(reloadedUi.getByRole('button',{name:'내 계정',exact:true}));
fireEvent.click(await wait(() => reloadedUi.getByRole('button',{name:'로그아웃',exact:true})));
await wait(() => reloaded.location.hash === '');
assert.equal(failedLogoutRequests, 1);
assert.equal(reloaded.localStorage.getItem('sb-itda-test-auth-token'), null);
assert.equal(reloaded.localStorage.getItem('itda.lang'), 'ko');
assert.ok(reloadedUi.getByRole('button',{name:'로그인',exact:true}));
assert.equal(reloadedUi.queryByRole('button',{name:'내 제보',exact:true}), null);
assert.ok(reloadedUi.getByText(/이 브라우저에서 로그아웃했어요/));
const signedOutStorage = Object.fromEntries(Object.entries(reloaded.localStorage));
reloaded.close();
const signedOut = render(origin, {local:signedOutStorage});
await wait(() => signedOut.document.querySelector('.result'));
assert.ok(within(signedOut.document.body).getByRole('button',{name:'로그인',exact:true}));
signedOut.close();
assert.deepEqual(errors,[]);
console.log('PASS: Google PKCE, report submission, session persistence and local logout after a server failure');

failedReads.add('restaurants');
const lookup = render(origin);
const view = within(lookup.document.body);
const lookupButton = name => view.getByRole('button', {name, exact:true});
const lookupCount = () => lookup.document.querySelectorAll('.result').length;
const lookupError = text => wait(() => view.getByRole('alert').textContent.includes(text));
await lookupError('식당 목록을 불러오는 데 실패했습니다.');
assert.equal(lookupCount(), 0);
const lookupSearch = view.getByLabelText('검색어');
function searchFor(value) {
  fireEvent.change(lookupSearch, {target:{value}});
  fireEvent.submit(lookupSearch.form);
}
searchFor('초록');
await lookupError('검색 결과를 불러오는 데 실패했습니다.');
await click(lookupButton('검색 지우기'));
await click(lookupButton('식재료 조건 선택'));
await click(view.getByRole('checkbox', {name:'돼지고기 없음'}));
await click(lookupButton('결과 보기'));
await lookupError('조건에 맞는 결과를 불러오는 데 실패했습니다.');
assert.equal(view.queryByText('조건을 만족하는 결과가 없습니다.'), null);

failedReads.delete('restaurants');
failedReads.add('reports');
emptyReads.add('menus');
await click(lookupButton('다시 시도'));
await wait(() => view.getByText('조건을 만족하는 결과가 없습니다.'));
await wait(() => lookup.document.querySelector('.toast')?.textContent.includes('조건에 맞는 식당이 없습니다.'));
assert.equal(view.queryByRole('alert'), null);
assert.equal(lookup.document.querySelectorAll('.itda-map-pin').length, 0);
await click(lookupButton('검색 및 필터 초기화'));
await wait(() => lookupCount() > 0);
searchFor('아무 데도 없는 검색어');
await wait(() => view.getByText('일치하는 결과가 없습니다.'));
searchFor('   ');
await wait(() => view.queryByText('일치하는 결과가 없습니다.') === null);
assert.equal(lookupCount(), 0);
assert.equal(view.queryByText('표시할 식당이 없습니다.'), null);
lookup.close();
failedReads.clear();
emptyReads.clear();

failedReads.add('restaurants');
const place = render(origin + '#page=restaurant&id=leaf');
const placeUi = within(place.document.body);
await wait(() => placeUi.getByRole('alert').textContent.includes('식당 정보를 불러오는 데 실패했습니다.'));
failedReads.delete('restaurants');
failedReads.add('menus');
await click(placeUi.getByRole('button', {name:'다시 시도',exact:true}));
await wait(() => placeUi.getByRole('heading', {name:'초록한끼'}));
assert.match(placeUi.getByRole('alert').textContent, /메뉴 목록을 불러오는 데 실패했습니다/);
assert.equal(placeUi.queryByText('등록된 메뉴가 없습니다.'), null);
failedReads.delete('menus');
await click(placeUi.getByRole('button', {name:'다시 시도',exact:true}));
await wait(() => placeUi.getByRole('button', {name:/가든 채소 보울/}));
assert.equal(placeUi.queryByRole('alert'), null);
place.close();

failedReads.add('menus');
const ingredientPage = render(origin + '#page=menu&id=garden');
const ingredientsUi = within(ingredientPage.document.body);
await wait(() => ingredientsUi.getByRole('alert').textContent.includes('식재료 정보를 불러오는 데 실패했습니다.'));
assert.equal(ingredientsUi.queryByText('해당 메뉴 정보를 찾을 수 없습니다.'), null);
failedReads.clear();
await click(ingredientsUi.getByRole('button', {name:'다시 시도',exact:true}));
await wait(() => ingredientsUi.getByRole('heading', {name:'식재료 정보'}));
assert.equal(ingredientsUi.queryByRole('alert'), null);
ingredientPage.close();
assert.deepEqual(errors,[]);
console.log('PASS: separate search and filter empty results, whitespace, lookup errors and retry without blocking the catalog on report errors');

const connections = [];
class CatalogSocket extends FixtureRealtimeSocket {
  constructor(url) {
    super(url);
    connections.push(this);
  }
}
const explorer = render(origin, {socket:CatalogSocket});
await wait(() => connections[0]?.subscription);
const liveDetail = render(origin + '#page=menu&id=garden', {socket:CatalogSocket});
await wait(() => connections[1]?.subscription);
const [explorerSocket, detailSocket] = connections;
assert.deepEqual(explorerSocket.subscription.filters, [{event:'UPDATE',schema:'public',table:'catalog_revision'}]);
const explorerUi = within(explorer.document.body);
const detailUi = within(liveDetail.document.body);
const resultsCount = () => explorer.document.querySelectorAll('.result').length;
const porkState = () => within(detailUi.getByRole('region',{name:'식재료 정보'}))
  .getByText('돼지고기',{exact:true}).nextElementSibling.dataset.state;
const liveSearch = await wait(() => explorerUi.getByLabelText('검색어'));
fireEvent.change(liveSearch,{target:{value:'가든 채소 보울'}});
fireEvent.submit(liveSearch.form);
await click(explorerUi.getByRole('button',{name:'식재료 조건 선택'}));
await click(explorerUi.getByRole('checkbox',{name:'돼지고기 없음'}));
await click(explorerUi.getByRole('button',{name:'결과 보기'}));
await wait(() => resultsCount() === 1 && porkState() === 'no');
assert.equal(explorer.document.querySelectorAll('.itda-map-pin').length,1);
const publishedMenu = catalog.menus.find(menu=>menu.id==='garden');
publishedMenu.ingredients.pork = 'yes';
explorerSocket.publishRevision(1);
detailSocket.publishRevision(1);
await wait(() => resultsCount() === 0 && porkState() === 'yes');
assert.equal(explorer.document.querySelectorAll('.itda-map-pin').length,0);

detailSocket.interruptSubscription();
publishedMenu.ingredients.pork = 'no';
await wait(() => detailSocket.joins === 2 && porkState() === 'no');
assert.equal(resultsCount(),0);
explorerSocket.publishRevision(2);
await wait(() => resultsCount() === 1);
catalog.restaurants.find(restaurant=>restaurant.id==='leaf').hidden = true;
explorerSocket.publishRevision(3);
detailSocket.publishRevision(3);
await wait(() => resultsCount() === 0 && detailUi.getByText('해당 메뉴 정보를 찾을 수 없습니다.'));
assert.equal(explorer.document.querySelectorAll('.itda-map-pin').length,0);
explorer.close();
liveDetail.close();
assert.deepEqual(errors,[]);
console.log('PASS: other open clients refresh menu details, selected filters and map pins after approvals and reconnect.');

