export interface Token {
    readonly text: string;
    readonly start: number;
    readonly end: number;
    readonly kind: "identifier" | "string" | "number" | "punctuation";
}
export declare function tokenize(source: string): Array<Token>;
//# sourceMappingURL=codeTokens.d.ts.map