/**
 * 国内版注册必须勾选「我已满 18 周岁」（2026-12-17 主人批准）。字段名 confirmedAge16 保持不变，避免已有客户端发不出请求。
 * 国内版返回中文，国际版（MARKET_REGION=global）返回英文。只认布尔 true，字符串 'true' 也不行。
 */
export const AGE_CONFIRMATION_MESSAGE =
  process.env.MARKET_REGION === 'global'
    ? 'Please confirm that you are 16 or older'
    : '请确认您已年满 18 周岁';
