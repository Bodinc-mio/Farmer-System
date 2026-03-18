// ============================================================
//  AgriShop Pro — Google Apps Script Backend (Supabase Edition)
//  ไฟล์: Code.gs  v3.0
//  — เพิ่มข้อมูลสมาชิกแบบครบถ้วน: เลขบัตร, เพศ, อายุ,
//    ที่อยู่แยกตำบล/อำเภอ/จังหวัด, กลุ่มพืช, จำนวนไร่,
//    แปลงเพาะปลูกพร้อม GPS coordinates
// ============================================================

const SUPABASE_URL     = 'https://ooixxrchskvijqdaamxs.supabase.co';
const SUPABASE_ANON    = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9vaXh4cmNoc2t2aWpxZGFhbXhzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3ODM1OTgsImV4cCI6MjA4OTM1OTU5OH0.2V4VgvURDrkDeBvo3wxkwVfLcnZCwguz6NsLgiioiQk';
const SUPABASE_SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9vaXh4cmNoc2t2aWpxZGFhbXhzIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3Mzc4MzU5OCwiZXhwIjoyMDg5MzU5NTk4fQ.zt4uyaPyDLSMbsVLM0FNIILouUOuGVknoVVT-tacfwk';
const DRIVE_ROOT_FOLDER_ID = '1Z16DbuKL-YE46qnx70pmBoFqE-NdhnEk';

// ════════════════════════════════════════════════════════════
//  ENTRY POINTS
// ════════════════════════════════════════════════════════════

function doGet(e) {
  const page = (e && e.parameter && e.parameter.page) ? e.parameter.page : 'login';
  if (page === 'app') {
    return HtmlService.createTemplateFromFile('Index')
      .evaluate()
      .setTitle('AgriShop Pro — ระบบร้านเกษตร')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return HtmlService.createTemplateFromFile('Login')
    .evaluate()
    .setTitle('AgriShop Pro — เข้าสู่ระบบ')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  try {
    const params = JSON.parse(e.postData.contents);
    const action = params.action;
    let result;
    switch (action) {
      case 'login':             result = login(params.username, params.password); break;
      case 'changePassword':    result = changePassword(params.username, params.oldPass, params.newPass); break;
      case 'getMembers':        result = getMembers();                   break;
      case 'getMember':         result = getMember(params.id);           break;
      case 'addMember':         result = addMember(params.data);         break;
      case 'updateMember':      result = updateMember(params.data);      break;
      case 'deleteMember':      result = deleteMember(params.id);        break;
      case 'getPlots':          result = getPlots(params.memberId);      break;
      case 'addPlot':           result = addPlot(params.data);           break;
      case 'updatePlot':        result = updatePlot(params.data);        break;
      case 'deletePlot':        result = deletePlot(params.id);          break;
      case 'getProducts':       result = getProducts();                  break;
      case 'addProduct':        result = addProduct(params.data);        break;
      case 'updateProduct':     result = updateProduct(params.data);     break;
      case 'deleteProduct':     result = deleteProduct(params.id);       break;
      case 'getOrders':         result = getOrders();                    break;
      case 'createOrder':       result = createOrder(params.data);       break;
      case 'updateOrderStatus': result = updateOrderStatus(params.id, params.status); break;
      case 'getOrderItems':     result = getOrderItems(params.orderId);  break;
      case 'getDashboard':      result = getDashboardStats();            break;
      case 'uploadFile':        result = uploadFile(params.data);        break;
      case 'getFiles':          result = getFiles(params.memberId, params.fileType); break;
      case 'deleteFile':        result = deleteFile(params.fileId, params.metaId);   break;
      case 'getFileUrl':        result = getFileUrl(params.fileId);      break;
      default: result = { success: false, message: 'Unknown action: ' + action };
    }
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, message: err.message })).setMimeType(ContentService.MimeType.JSON);
  }
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// ════════════════════════════════════════════════════════════
//  SUPABASE HELPERS
// ════════════════════════════════════════════════════════════

function supaFetch(endpoint, method, body, extraHeaders, useService) {
  const key  = useService ? SUPABASE_SERVICE : SUPABASE_ANON;
  const url  = SUPABASE_URL + endpoint;
  const options = {
    method: method || 'GET',
    headers: {
      'apikey': key, 'Authorization': 'Bearer ' + key,
      'Content-Type': 'application/json', 'Prefer': 'return=representation',
      ...(extraHeaders || {}),
    },
    muteHttpExceptions: true,
  };
  if (body) options.payload = JSON.stringify(body);
  const res  = UrlFetchApp.fetch(url, options);
  const code = res.getResponseCode();
  const text = res.getContentText();
  if (code >= 400) throw new Error('Supabase error ' + code + ': ' + text);
  try { return JSON.parse(text); } catch (_) { return text; }
}

// ════════════════════════════════════════════════════════════
//  AUTH
// ════════════════════════════════════════════════════════════

function login(username, password) {
  if (!username || !password) return { success: false, message: 'กรุณากรอก username และ password' };
  const rows = supaFetch(`/rest/v1/users?username=eq.${encodeURIComponent(username)}&status=eq.Active&select=id,username,name,role,password`, 'GET', null, null, true);
  if (!rows || rows.length === 0) return { success: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' };
  if (rows[0].password !== password) return { success: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' };
  const u = rows[0];
  return { success: true, user: { id: u.id, username: u.username, role: u.role, name: u.name } };
}

function changePassword(username, oldPass, newPass) {
  const rows = supaFetch(`/rest/v1/users?username=eq.${encodeURIComponent(username)}&select=id,password`, 'GET', null, null, true);
  if (!rows || rows.length === 0) return { success: false, message: 'ไม่พบผู้ใช้งาน' };
  if (rows[0].password !== oldPass) return { success: false, message: 'รหัสผ่านเดิมไม่ถูกต้อง' };
  supaFetch(`/rest/v1/users?id=eq.${rows[0].id}`, 'PATCH', { password: newPass }, null, true);
  return { success: true, message: 'เปลี่ยนรหัสผ่านสำเร็จ' };
}

// ════════════════════════════════════════════════════════════
//  MEMBERS  (ตาราง: members — ดู SQL ใน supabase_setup.sql)
//
//  fields:
//   id, member_code, first_name, last_name, national_id,
//   gender, age, phone, email,
//   address_detail, subdistrict, district, province,
//   crop_group, total_rai,
//   points, level, join_date, status, created_at
// ════════════════════════════════════════════════════════════

function getMembers() {
  const data = supaFetch('/rest/v1/members?select=*&order=created_at.desc', 'GET', null, null, true);
  return { success: true, data };
}

function getMember(id) {
  const rows = supaFetch(`/rest/v1/members?id=eq.${id}&select=*`, 'GET', null, null, true);
  if (!rows || rows.length === 0) return { success: false, message: 'ไม่พบสมาชิก' };
  return { success: true, data: rows[0] };
}

function addMember(d) {
  const code = 'M' + Date.now().toString(36).toUpperCase();
  const rows = supaFetch('/rest/v1/members', 'POST', {
    member_code:    code,
    first_name:     d.first_name     || null,
    last_name:      d.last_name      || null,
    national_id:    d.national_id    || null,
    gender:         d.gender         || null,
    age:            d.age            ? Number(d.age)       : null,
    phone:          d.phone          || null,
    email:          d.email          || null,
    address_detail: d.address_detail || null,
    subdistrict:    d.subdistrict    || null,
    district:       d.district       || null,
    province:       d.province       || null,
    crop_group:     d.crop_group     || null,
    total_rai:      d.total_rai      ? Number(d.total_rai) : 0,
    points:         0,
    level:          'Bronze',
    join_date:      new Date().toISOString().split('T')[0],
    status:         'Active',
  }, null, true);
  const created = Array.isArray(rows) ? rows[0] : rows;
  return { success: true, message: 'เพิ่มสมาชิกสำเร็จ', id: created.id, member_code: created.member_code };
}

function updateMember(d) {
  const level = d.points >= 5000 ? 'Gold' : d.points >= 2000 ? 'Silver' : 'Bronze';
  supaFetch(`/rest/v1/members?id=eq.${d.id}`, 'PATCH', {
    first_name:     d.first_name     || null,
    last_name:      d.last_name      || null,
    national_id:    d.national_id    || null,
    gender:         d.gender         || null,
    age:            d.age            ? Number(d.age)       : null,
    phone:          d.phone          || null,
    email:          d.email          || null,
    address_detail: d.address_detail || null,
    subdistrict:    d.subdistrict    || null,
    district:       d.district       || null,
    province:       d.province       || null,
    crop_group:     d.crop_group     || null,
    total_rai:      d.total_rai      ? Number(d.total_rai) : 0,
    points:         Number(d.points) || 0,
    level,
    status:         d.status         || 'Active',
  }, null, true);
  return { success: true, message: 'อัปเดตสมาชิกสำเร็จ' };
}

function deleteMember(id) {
  supaFetch(`/rest/v1/farm_plots?member_id=eq.${id}`, 'DELETE', null, null, true);
  supaFetch(`/rest/v1/members?id=eq.${id}`, 'DELETE', null, null, true);
  return { success: true, message: 'ลบสมาชิกสำเร็จ' };
}

// ════════════════════════════════════════════════════════════
//  FARM PLOTS  (ตาราง: farm_plots)
//  แปลงเพาะปลูกแต่ละแปลงของสมาชิก พร้อม GPS tag
//
//  fields:
//   id, member_id, plot_no, plot_name, area_rai,
//   crop_type, gps_lat, gps_lng, gps_accuracy,
//   gps_label, note, created_at
// ════════════════════════════════════════════════════════════

function getPlots(memberId) {
  const data = supaFetch(`/rest/v1/farm_plots?member_id=eq.${memberId}&select=*&order=plot_no.asc`, 'GET', null, null, true);
  return { success: true, data: data || [] };
}

function addPlot(d) {
  const rows = supaFetch('/rest/v1/farm_plots', 'POST', {
    member_id:    d.member_id,
    plot_no:      Number(d.plot_no)   || 1,
    plot_name:    d.plot_name         || null,
    area_rai:     Number(d.area_rai)  || 0,
    crop_type:    d.crop_type         || null,
    gps_lat:      d.gps_lat           ? Number(d.gps_lat)       : null,
    gps_lng:      d.gps_lng           ? Number(d.gps_lng)       : null,
    gps_accuracy: d.gps_accuracy      ? Number(d.gps_accuracy)  : null,
    gps_label:    d.gps_label         || null,
    note:         d.note              || null,
  }, null, true);
  const created = Array.isArray(rows) ? rows[0] : rows;
  return { success: true, message: 'เพิ่มแปลงสำเร็จ', id: created.id };
}

function updatePlot(d) {
  supaFetch(`/rest/v1/farm_plots?id=eq.${d.id}`, 'PATCH', {
    plot_no:      Number(d.plot_no)   || 1,
    plot_name:    d.plot_name         || null,
    area_rai:     Number(d.area_rai)  || 0,
    crop_type:    d.crop_type         || null,
    gps_lat:      d.gps_lat           ? Number(d.gps_lat)       : null,
    gps_lng:      d.gps_lng           ? Number(d.gps_lng)       : null,
    gps_accuracy: d.gps_accuracy      ? Number(d.gps_accuracy)  : null,
    gps_label:    d.gps_label         || null,
    note:         d.note              || null,
  }, null, true);
  return { success: true, message: 'อัปเดตแปลงสำเร็จ' };
}

function deletePlot(id) {
  supaFetch(`/rest/v1/farm_plots?id=eq.${id}`, 'DELETE', null, null, true);
  return { success: true, message: 'ลบแปลงสำเร็จ' };
}

// ════════════════════════════════════════════════════════════
//  PRODUCTS
// ════════════════════════════════════════════════════════════

function getProducts() {
  const data = supaFetch('/rest/v1/products?select=*&order=created_at.desc', 'GET', null, null, true);
  return { success: true, data };
}
function addProduct(d) {
  const code = 'P' + Date.now().toString(36).toUpperCase();
  const rows = supaFetch('/rest/v1/products', 'POST', {
    product_code: code, name: d.name, category: d.category, unit: d.unit,
    price: Number(d.price)||0, stock: Number(d.stock)||0,
    description: d.description||null, status: 'Active',
  }, null, true);
  return { success: true, message: 'เพิ่มสินค้าสำเร็จ', id: (Array.isArray(rows)?rows[0]:rows).id };
}
function updateProduct(d) {
  supaFetch(`/rest/v1/products?id=eq.${d.id}`, 'PATCH', {
    name: d.name, category: d.category, unit: d.unit,
    price: Number(d.price)||0, stock: Number(d.stock)||0,
    description: d.description||null, status: d.status||'Active',
  }, null, true);
  return { success: true, message: 'อัปเดตสินค้าสำเร็จ' };
}
function deleteProduct(id) {
  supaFetch(`/rest/v1/products?id=eq.${id}`, 'DELETE', null, null, true);
  return { success: true, message: 'ลบสินค้าสำเร็จ' };
}

// ════════════════════════════════════════════════════════════
//  ORDERS
// ════════════════════════════════════════════════════════════

function getOrders() {
  return { success: true, data: supaFetch('/rest/v1/orders?select=*&order=created_at.desc','GET',null,null,true) };
}
function createOrder(d) {
  const orderCode = 'O' + Date.now().toString(36).toUpperCase();
  let total = 0;
  d.items.forEach(i => { total += Number(i.qty)*Number(i.price); });
  const points = Math.floor(total/100);
  const order  = (rows => Array.isArray(rows)?rows[0]:rows)(supaFetch('/rest/v1/orders','POST',{
    order_code:orderCode, member_id:d.memberID||null, member_name:d.memberName||'ลูกค้าทั่วไป',
    total, points_earned:points, pay_method:d.payMethod||'เงินสด', status:'Completed', note:d.note||null,
  },null,true));
  d.items.forEach(item => {
    const subtotal = Number(item.qty)*Number(item.price);
    supaFetch('/rest/v1/order_items','POST',{order_id:order.id,product_id:item.productID||null,product_name:item.productName,qty:Number(item.qty),price:Number(item.price),subtotal},null,true);
    if(item.productID){
      const p=supaFetch(`/rest/v1/products?id=eq.${item.productID}&select=stock`,'GET',null,null,true);
      if(p&&p.length>0) supaFetch(`/rest/v1/products?id=eq.${item.productID}`,'PATCH',{stock:Math.max(0,Number(p[0].stock)-Number(item.qty))},null,true);
    }
  });
  if(d.memberID&&points>0){
    const m=supaFetch(`/rest/v1/members?id=eq.${d.memberID}&select=points`,'GET',null,null,true);
    if(m&&m.length>0){
      const np=Number(m[0].points||0)+points;
      supaFetch(`/rest/v1/members?id=eq.${d.memberID}`,'PATCH',{points:np,level:np>=5000?'Gold':np>=2000?'Silver':'Bronze'},null,true);
    }
  }
  return { success:true, message:'สร้างออเดอร์สำเร็จ', orderID:order.id, orderCode, total, points };
}
function updateOrderStatus(id,status){
  supaFetch(`/rest/v1/orders?id=eq.${id}`,'PATCH',{status},null,true);
  return { success:true, message:'อัปเดตสถานะสำเร็จ' };
}
function getOrderItems(orderId){
  return { success:true, data:supaFetch(`/rest/v1/order_items?order_id=eq.${orderId}&select=*`,'GET',null,null,true) };
}

// ════════════════════════════════════════════════════════════
//  DASHBOARD
// ════════════════════════════════════════════════════════════

function getDashboardStats() {
  const members  = supaFetch('/rest/v1/members?select=status,level,total_rai','GET',null,null,true)||[];
  const products = supaFetch('/rest/v1/products?select=status,stock','GET',null,null,true)||[];
  const orders   = supaFetch('/rest/v1/orders?select=total,order_date,status','GET',null,null,true)||[];
  const lowStock = supaFetch('/rest/v1/products?status=eq.Active&stock=lte.5&select=name,category,stock,unit','GET',null,null,true)||[];
  const plots    = supaFetch('/rest/v1/farm_plots?select=area_rai','GET',null,null,true)||[];

  const today      = new Date().toISOString().split('T')[0];
  const todayOrders= orders.filter(o=>(o.order_date||'').startsWith(today));
  const totalRev   = orders.reduce((s,o)=>s+(Number(o.total)||0),0);
  const todayRev   = todayOrders.reduce((s,o)=>s+(Number(o.total)||0),0);
  const totalRai   = members.reduce((s,m)=>s+(Number(m.total_rai)||0),0);

  const salesByDay={};
  for(let i=6;i>=0;i--){
    const d=new Date(); d.setDate(d.getDate()-i);
    salesByDay[(d.getMonth()+1).toString().padStart(2,'0')+'/'+d.getDate().toString().padStart(2,'0')]=0;
  }
  orders.forEach(o=>{
    const dt=(o.order_date||'').substring(5,10).replace('-','/');
    if(salesByDay[dt]!==undefined) salesByDay[dt]+=Number(o.total)||0;
  });

  return { success:true, data:{
    totalMembers:members.length, activeMembers:members.filter(m=>m.status==='Active').length,
    totalProducts:products.length, activeProducts:products.filter(p=>p.status==='Active').length,
    totalOrders:orders.length, todayOrders:todayOrders.length,
    totalRevenue:totalRev, todayRevenue:todayRev,
    totalRai, totalPlots:plots.length,
    lowStock, salesByDay,
    memberLevels:{
      Bronze:members.filter(m=>m.level==='Bronze').length,
      Silver:members.filter(m=>m.level==='Silver').length,
      Gold:members.filter(m=>m.level==='Gold').length,
    }
  }};
}

// ════════════════════════════════════════════════════════════
//  GOOGLE DRIVE — FILE MANAGEMENT
// ════════════════════════════════════════════════════════════

function uploadFile(data) {
  const subFolderName = {pdf:'pdf',image:'members',excel:'excel'}[data.fileType]||'other';
  const rootFolder = DriveApp.getFolderById(DRIVE_ROOT_FOLDER_ID);
  const ex = rootFolder.getFoldersByName(subFolderName);
  const sub = ex.hasNext() ? ex.next() : rootFolder.createFolder(subFolderName);
  const blob = Utilities.newBlob(Utilities.base64Decode(data.base64), data.mimeType, data.fileName);
  const file = sub.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const driveFileId=file.getId(), driveUrl=file.getUrl(), fileSize=file.getSize();
  const metaRows = supaFetch('/rest/v1/file_metadata','POST',{
    drive_file_id:driveFileId, file_name:data.fileName, file_type:data.fileType||'other',
    mime_type:data.mimeType, owner_id:data.ownerId||null, owner_type:data.ownerType||null,
    owner_name:data.ownerName||null, drive_url:driveUrl, file_size:fileSize, uploaded_by:data.uploadedBy||null,
  },null,true);
  const meta=Array.isArray(metaRows)?metaRows[0]:metaRows;
  return { success:true, message:'อัปโหลดไฟล์สำเร็จ', fileId:driveFileId, metaId:meta.id, driveUrl, fileSize };
}
function getFiles(memberId,fileType){
  let q='/rest/v1/file_metadata?select=*&order=created_at.desc';
  if(memberId) q+=`&owner_id=eq.${memberId}`;
  if(fileType)  q+=`&file_type=eq.${encodeURIComponent(fileType)}`;
  return { success:true, data:supaFetch(q,'GET',null,null,true)||[] };
}
function deleteFile(driveFileId,metaId){
  try{DriveApp.getFileById(driveFileId).setTrashed(true);}catch(e){}
  if(metaId) supaFetch(`/rest/v1/file_metadata?id=eq.${metaId}`,'DELETE',null,null,true);
  return { success:true, message:'ลบไฟล์สำเร็จ' };
}
function getFileUrl(driveFileId){
  const file=DriveApp.getFileById(driveFileId);
  return { success:true, url:file.getUrl(), previewUrl:`https://drive.google.com/file/d/${driveFileId}/preview` };
}
