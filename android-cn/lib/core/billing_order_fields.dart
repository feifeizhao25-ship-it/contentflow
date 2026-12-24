/// 兼容后端下单响应里的驼峰与下划线字段，避免只读 orderNo 时拿不到订单号。
String billingOrderNo(Map<dynamic, dynamic>? order) {
  if (order == null) return '';
  final value = order['orderNo'] ?? order['order_no'] ?? '';
  return '$value'.trim();
}

String billingPaymentUrl(Map<dynamic, dynamic>? order) {
  if (order == null) return '';
  final value = order['paymentUrl'] ?? order['payment_url'] ?? '';
  return '$value'.trim();
}

bool isCustomOrEnterprisePlan(Map<dynamic, dynamic>? plan) {
  if (plan == null) return false;
  final id = '${plan['id'] ?? ''}'.trim();
  return plan['custom'] == true || id == 'enterprise';
}
