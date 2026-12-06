export type SettingsArea="detail"|"related"|"banner"|"footer"|"product";
export const SETTINGS_AREAS: {id:SettingsArea;title:string;description:string}[]=[
 {id:"detail",title:"1. Chi tiết sản phẩm",description:"Bố cục ảnh, thông tin mua hàng và mô tả."},
 {id:"related",title:"2. Sản phẩm gợi ý",description:"Số lượng sản phẩm gợi ý và đã xem gần đây."},
 {id:"banner",title:"3. Banner cuối trang",description:"Ảnh hoặc video riêng, nằm dưới sản phẩm gợi ý."},
 {id:"footer",title:"4. Chân trang",description:"Ảnh nền, liên kết, đăng ký email và bản quyền."},
 {id:"product",title:"5. Riêng từng sản phẩm",description:"Bố cục riêng, bảng số đo và sản phẩm gợi ý ưu tiên."},
];
export default function ProductSettingsDiagram({area}:{area:SettingsArea}){
 const fill=(id:SettingsArea)=>area===id||(area==="product"&&id==="detail")?"#efe2c8":"#f4f4f3";
 return <figure className="pds-diagram"><svg viewBox="0 0 640 300" role="img" aria-label="Sơ đồ vị trí các khu vực trên trang sản phẩm">
 <rect x="1" y="1" width="638" height="298" rx="12" fill="white" stroke="#dedbd5"/>
 <rect x="16" y="14" width="608" height="21" fill="#20251f"/><text x="320" y="29" textAnchor="middle" fill="white" fontSize="11">THE 1970 · TRANG SẢN PHẨM</text>
 <rect x="16" y="45" width="608" height="92" rx="6" fill={fill('detail')}/>
 <rect x="28" y="55" width="170" height="71" rx="4" fill="#bcb7ad"/><path d="M70 115 115 73 155 115Z" fill="#dedbd5"/>
 <text x="216" y="70" fontSize="13" fontWeight="600">1. Ảnh &amp; thông tin sản phẩm</text>
 <text x="216" y="91" fontSize="11">Tên sản phẩm · Giá · Chọn màu / size</text>
 <rect x="216" y="105" width="145" height="20" fill="#30332d"/><text x="288" y="119" textAnchor="middle" fill="white" fontSize="10">THÊM VÀO GIỎ</text>
 <rect x="16" y="145" width="608" height="36" rx="5" fill={fill('related')}/><text x="28" y="167" fontSize="12">2. Có thể bạn quan tâm</text>
 {[0,1,2,3].map(i=><rect key={i} x={370+i*60} y="151" width="49" height="24" rx="3" fill="#bcb7ad"/>)}
 <rect x="16" y="189" width="608" height="32" rx="5" fill={fill('banner')}/><text x="320" y="210" textAnchor="middle" fontSize="12">3. BANNER ẢNH / VIDEO — một vùng riêng</text>
 <rect x="16" y="229" width="608" height="22" fill={fill('related')}/><text x="28" y="244" fontSize="11">Đã xem gần đây</text>
 <rect x="16" y="259" width="608" height="28" rx="5" fill={fill('footer')}/><text x="320" y="278" textAnchor="middle" fontSize="12">4. CHÂN TRANG — liên kết · email · ảnh nền</text>
 </svg><figcaption>Phần đang chỉnh được tô vàng. Sơ đồ minh họa vị trí, không phải tỷ lệ hiển thị thực tế.</figcaption></figure>;
}
