import { terms } from "./terms";
const gods =
  "Thanh Long|Minh Đường|Thiên Hình|Chu Tước|Kim Quỹ|Kim Đường|Bạch Hổ|Ngọc Đường|Thiên Lao|Huyền Vũ|Tư Mệnh|Câu Trần".split(
    "|",
  );
const stars =
  "Giác Cang Đê Phòng Tâm Vĩ Cơ Đẩu Ngưu Nữ Hư Nguy Thất Bích Khuê Lâu Vị Mão Tất Chủy Sâm Tỉnh Quỷ Liễu Tinh Trương Dực Chẩn".split(
    " ",
  );
const elements =
  "Hải Trung Kim|Lư Trung Hỏa|Đại Lâm Mộc|Lộ Bàng Thổ|Kiếm Phong Kim|Sơn Đầu Hỏa|Giản Hạ Thủy|Thành Đầu Thổ|Bạch Lạp Kim|Dương Liễu Mộc|Tuyền Trung Thủy|Ốc Thượng Thổ|Tích Lịch Hỏa|Tùng Bách Mộc|Trường Lưu Thủy|Sa Trung Kim|Sơn Hạ Hỏa|Bình Địa Mộc|Bích Thượng Thổ|Kim Bạch Kim|Phú Đăng Hỏa|Thiên Hà Thủy|Đại Trạch Thổ|Thoa Xuyến Kim|Tang Đố Mộc|Đại Khê Thủy|Sa Trung Thổ|Thiên Thượng Hỏa|Thạch Lựu Mộc|Đại Hải Thủy".split(
    "|",
  );
const seasons =
  "Tiểu hàn|Đại hàn|Lập xuân|Vũ thủy|Kinh trập|Xuân phân|Thanh minh|Cốc vũ|Lập hạ|Tiểu mãn|Mang chủng|Hạ chí|Tiểu thử|Đại thử|Lập thu|Xử thử|Bạch lộ|Thu phân|Hàn lộ|Sương giáng|Lập đông|Tiểu tuyết|Đại tuyết|Đông chí".split(
    "|",
  );
const tasks = [
  ["Kiến", "Gặp đối tác, nhận nhiệm vụ mới", "Động thổ"],
  ["Trừ", "Dọn nhà, bỏ đồ cũ", "Mở cửa hàng, cưới hỏi"],
  ["Mãn", "Nhập hàng, tích trữ", "Tranh tụng"],
  ["Bình", "Bảo dưỡng, sửa sang nhà cửa", "Đào móng"],
  ["Định", "Ký kết, nhập học", "Đi xa"],
  ["Chấp", "Chăm cây, tu bổ nhà", "Dọn về nhà mới"],
  ["Phá", "Tháo dỡ công trình cũ", "Khởi công, cưới hỏi"],
  ["Nguy", "Sắp xếp việc trong nhà", "Đi đường dài"],
  ["Thành", "Mở cửa hàng, về nhà mới", "Khởi kiện"],
  ["Thu", "Nhập kho, thu hoạch", "Khai trương"],
  ["Khai", "Bắt đầu công việc mới", "Đào đất"],
  ["Bế", "Hoàn tất việc còn dở", "Khai trương, đi xa"],
];
const signs =
  "Ma Kết|Bảo Bình|Song Ngư|Bạch Dương|Kim Ngưu|Song Tử|Cự Giải|Sư Tử|Xử Nữ|Thiên Bình|Bọ Cạp|Nhân Mã".split(
    "|",
  );
const chi = "Tý Sửu Dần Mão Thìn Tỵ Ngọ Mùi Thân Dậu Tuất Hợi".split(" ");
export function almanac({
  i,
  j,
  m,
  M,
  D,
  d,
}: {
  i: number;
  j: number;
  m: number;
  M: number;
  D: number;
  d: number;
}) {
  const stem = (j + 9) % 10,
    branch = (j + 1) % 12,
    g = (branch + 24 - 2 * (Math.abs(m) - 1)) % 12;
  // Use the local calendar date of the solar transition for the daily officer.
  let a = 0,
    b = terms.length;
  while (b - a > 1) {
    const k = (a + b) >> 1;
    if (terms[k] < (i + 1) * 86400) a = k;
    else b = k;
  }
  const r = (branch + 12 - ((Math.floor(a / 2) + 1) % 12)) % 12;
  const [officer, yes, no] = tasks[r],
    nap = elements[Math.floor(((j + 49) % 60) / 2)];
  const transition = Math.floor(terms[a] / 86400) === i;
  const sign =
    signs[
      (M -
        1 +
        Number(D >= [20, 19, 21, 20, 21, 21, 23, 23, 23, 23, 22, 22][M - 1])) %
        12
    ];
  return {
    good: [0, 1, 4, 5, 7, 10].includes(g),
    god: gods[g],
    star: stars[(j - 2461404 + 19 + 60000 * 28) % 28],
    nap,
    element: nap.split(" ")[2],
    opposite: chi[(branch + 6) % 12],
    sign,
    officer,
    yes,
    no,
    joy: ["Đông Bắc", "Tây Bắc", "Tây Nam", "Nam", "Đông Nam"][stem % 5],
    wealth: [
      "Đông Nam",
      "Đông Nam",
      "Đông",
      "Đông",
      "Bắc",
      "Nam",
      "Tây Nam",
      "Tây Nam",
      "Tây",
      "Tây Bắc",
    ][stem],
    season: transition
      ? seasons[(a + 23) % 24] + " → " + seasons[a % 24]
      : seasons[a % 24],
    uncertain: [30807, 39400, 42294].includes(i - d + 1),
  };
}
