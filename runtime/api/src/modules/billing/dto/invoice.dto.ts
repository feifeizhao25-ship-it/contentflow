import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ApplyInvoiceDto {
  @IsString({ message: '请选择个人或企业抬头' })
  @IsIn(['personal', 'enterprise'], { message: '请选择个人或企业抬头' })
  title_type!: string;

  @IsString({ message: '请填写发票抬头' })
  @MaxLength(100, { message: '发票抬头过长' })
  title!: string;

  @IsOptional()
  @IsString({ message: '纳税人识别号格式不正确' })
  @MaxLength(20, { message: '纳税人识别号须为 15 至 20 位大写字母或数字' })
  tax_id?: string;

  @IsString({ message: '请选择电子普通发票或电子专用发票' })
  @IsIn(['electronic_general', 'electronic_special'], { message: '请选择电子普通发票或电子专用发票' })
  invoice_type!: string;

  @IsString({ message: '请填写接收发票的邮箱' })
  @MaxLength(120, { message: '请填写有效的接收邮箱' })
  email!: string;

  @IsOptional()
  @IsString({ message: '开户行格式不正确' })
  @MaxLength(120, { message: '开户行过长' })
  bank_name?: string;

  @IsOptional()
  @IsString({ message: '银行账号格式不正确' })
  @MaxLength(120, { message: '银行账号过长' })
  bank_account?: string;

  @IsOptional()
  @IsString({ message: '地址格式不正确' })
  @MaxLength(120, { message: '地址过长' })
  address?: string;

  @IsOptional()
  @IsString({ message: '电话格式不正确' })
  @MaxLength(40, { message: '电话过长' })
  phone?: string;

  @IsOptional()
  @IsString({ message: '备注格式不正确' })
  @MaxLength(500, { message: '备注过长' })
  note?: string;
}

export class IssueInvoiceDto {
  @IsString({ message: '请填写发票号码' })
  @MaxLength(40, { message: '发票号码过长' })
  invoice_number!: string;

  @IsOptional()
  @IsString({ message: '发票文件链接格式不正确' })
  @MaxLength(500, { message: '发票文件链接过长' })
  invoice_pdf_url?: string;

  @IsOptional()
  @IsString({ message: '备注格式不正确' })
  @MaxLength(500, { message: '备注过长' })
  note?: string;
}

export class RejectInvoiceDto {
  @IsString({ message: '请填写驳回原因' })
  @MaxLength(200, { message: '驳回原因过长' })
  reject_reason!: string;
}
