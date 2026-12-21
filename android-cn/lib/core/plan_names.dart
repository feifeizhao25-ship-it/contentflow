/// 国内在售套餐名，与后端 /billing/plans 的 name 对齐。未知代号原样显示，不编造档位。
String chinaPlanName(String plan) {
  switch (plan) {
    case 'free':
      return '免费版';
    case 'creator':
      return '创作者';
    case 'pro':
      return '专业版';
    case 'team':
      return '团队版';
    case 'enterprise':
      return '企业定制版';
    default:
      return plan;
  }
}
