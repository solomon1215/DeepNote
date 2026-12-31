/** mammoth 浏览器构建（无官方类型，按本项目用到的 API 声明） */
declare module 'mammoth/mammoth.browser' {
  export interface MammothMessage {
    type: string;
    message: string;
  }
  export interface MammothResult {
    value: string;
    messages: MammothMessage[];
  }
  export interface MammothInput {
    arrayBuffer: ArrayBuffer;
  }
  const mammoth: {
    convertToHtml: (input: MammothInput) => Promise<MammothResult>;
    extractRawText: (input: MammothInput) => Promise<MammothResult>;
  };
  export default mammoth;
}
