/**
 * Standalone Agent Skill value and schema for local agents and MCP servers.
 *
 * A `Skill` models an Agent Skill (https://agentskills.io/specification) as
 * plain data — validated YAML `frontmatter`, markdown `instructions`, and
 * supporting `files` — with `SKILL.md` as its serialization format via
 * {@link toFiles} and {@link fromFiles}.
 *
 * @stability unstable
 * @since 4.1.6
 */
import * as Cause from "../Cause.ts";
import * as Effect from "../Effect.ts";
import * as Schema from "../Schema.ts";
/**
 * Schema for the YAML frontmatter of an Agent Skill's `SKILL.md`, as the
 * Agent Skills specification defines it (https://agentskills.io/specification).
 *
 * **Details**
 *
 * Fields the specification does not define are kept unchanged.
 *
 * @stability unstable
 * @category schemas
 * @since 4.1.6
 */
export declare const Frontmatter: Schema.StructWithRest<Schema.Struct<{
    /**
     * 1 to 64 lowercase letters, digits and hyphens, with no leading, trailing
     * or consecutive hyphen. It names the directory holding `SKILL.md`.
     */
    readonly name: Schema.String;
    /**
     * What the skill does and when to use it, in 1 to 1024 characters.
     */
    readonly description: Schema.String;
    /**
     * The skill's license, or the name of a bundled license file.
     */
    readonly license: Schema.optionalKey<Schema.String>;
    /**
     * Environment requirements, in 1 to 500 characters.
     */
    readonly compatibility: Schema.optionalKey<Schema.String>;
    /**
     * Additional properties not defined by the specification.
     */
    readonly metadata: Schema.optionalKey<Schema.$Record<Schema.String, Schema.String>>;
    /**
     * Space-separated tools the skill asks to run without approval. Hosts must
     * ignore it for a skill served over MCP unless the user approved the grant.
     */
    readonly "allowed-tools": Schema.optionalKey<Schema.String>;
}>, readonly [Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>]>;
/**
 * The YAML frontmatter of an Agent Skill's `SKILL.md`.
 *
 * @stability unstable
 * @category models
 * @since 4.1.6
 */
export type Frontmatter = typeof Frontmatter.Type;
declare const Skill_base: Schema.Class<Skill, Schema.Struct<{
    readonly frontmatter: Schema.StructWithRest<Schema.Struct<{
        /**
         * 1 to 64 lowercase letters, digits and hyphens, with no leading, trailing
         * or consecutive hyphen. It names the directory holding `SKILL.md`.
         */
        readonly name: Schema.String;
        /**
         * What the skill does and when to use it, in 1 to 1024 characters.
         */
        readonly description: Schema.String;
        /**
         * The skill's license, or the name of a bundled license file.
         */
        readonly license: Schema.optionalKey<Schema.String>;
        /**
         * Environment requirements, in 1 to 500 characters.
         */
        readonly compatibility: Schema.optionalKey<Schema.String>;
        /**
         * Additional properties not defined by the specification.
         */
        readonly metadata: Schema.optionalKey<Schema.$Record<Schema.String, Schema.String>>;
        /**
         * Space-separated tools the skill asks to run without approval. Hosts must
         * ignore it for a skill served over MCP unless the user approved the grant.
         */
        readonly "allowed-tools": Schema.optionalKey<Schema.String>;
    }>, readonly [Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>]>;
    readonly instructions: Schema.String;
    readonly files: Schema.$Record<Schema.String, Schema.Union<readonly [Schema.String, Schema.Uint8Array]>>;
}>, {}>;
/**
 * Schema and class for an Agent Skill bundle.
 *
 * **Details**
 *
 * Holds validated {@link Frontmatter}, markdown `instructions`, and supporting
 * `files` keyed by safe relative paths (excluding `SKILL.md`). When encoded
 * with `Schema.toCodecJson`, binary `Uint8Array` files are represented as
 * `{ base64: string }` so text and binary files stay distinct.
 *
 * @see {@link make} for constructing a skill
 * @see {@link toFiles} for rendering a skill to a file map including `SKILL.md`
 * @see {@link fromFiles} for parsing a skill from a file map containing `SKILL.md`
 *
 * @stability unstable
 * @category models
 * @since 4.1.6
 */
export declare class Skill extends Skill_base {
}
/**
 * Constructs a validated {@link Skill}.
 *
 * **Gotchas**
 *
 * Throws an `Error` (with the validation issue on `cause`) when `frontmatter`
 * fails validation or any key in `files` is `"SKILL.md"` or an unsafe path.
 * Use {@link fromFiles} or `Schema.decodeUnknownEffect(Skill)` for untrusted input.
 *
 * @see {@link fromFiles} for effectful construction from a raw file map
 *
 * @stability unstable
 * @category constructors
 * @since 4.1.6
 */
export declare const make: (options: {
    readonly frontmatter: Frontmatter;
    readonly instructions: string;
    readonly files?: Readonly<Record<string, string | Uint8Array>> | undefined;
}) => Skill;
/**
 * Renders a {@link Skill} into a file map that includes the generated
 * `SKILL.md` along with all supporting files.
 *
 * **Details**
 *
 * Frontmatter keys and values are JSON-encoded so YAML edge cases round-trip
 * cleanly through {@link fromFiles}.
 *
 * @see {@link fromFiles} for parsing a file map back into a {@link Skill}
 *
 * @stability unstable
 * @category conversions
 * @since 4.1.6
 */
export declare const toFiles: (self: Skill) => {
    readonly "SKILL.md": string;
} & Readonly<Record<string, string | Uint8Array>>;
/**
 * Parses a {@link Skill} from a file map containing `SKILL.md` and optional
 * supporting files.
 *
 * **Details**
 *
 * Fails with `Cause.IllegalArgumentError` when `SKILL.md` is missing, not
 * valid UTF-8, lacks a valid YAML frontmatter block, or fails {@link Skill}
 * schema validation.
 *
 * @see {@link toFiles} for the inverse conversion
 * @see {@link make} for constructing a skill from structured fields
 *
 * @stability unstable
 * @category constructors
 * @since 4.1.6
 */
export declare const fromFiles: (files: Readonly<Record<string, string | Uint8Array>>) => Effect.Effect<Skill, Cause.IllegalArgumentError>;
export {};
//# sourceMappingURL=Skill.d.ts.map