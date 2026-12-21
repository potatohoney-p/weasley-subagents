import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, type TestContext } from "node:test";
import { buildPiArguments, buildWindowsShimCommandLine, PACKAGE_VERSION, parseArguments, runCli } from "../../install.mjs";

type SpawnOptions = { shell?: boolean; stdio?: unknown };
type SpawnCall = [command: string, args: string[], options: SpawnOptions];

function recordingSpawn(calls: SpawnCall[], result: object = { status: 0 }) {
	return (command: string, args: string[], options: SpawnOptions) => {
		calls.push([command, args, options]);
		return result as never;
	};
}

function captureErrors(t: TestContext): () => string[] {
	const errorMock = t.mock.method(console, "error", () => {});
	return () => errorMock.mock.calls.map((call) => String(call.arguments[0]));
}

function makeTempDir(t: TestContext, name = ""): string {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "weasley-installer-"));
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const dir = path.join(root, name);
	fs.mkdirSync(dir, { recursive: true });
	return dir;
}

// A stand-in for npm's pi.cmd shim: it forwards %* to a script that records argv.
function writeRecordingShim(binDir: string): void {
	fs.writeFileSync(path.join(binDir, "record-argv.cjs"), 'require("node:fs").writeFileSync(process.env.ARGV_OUT, JSON.stringify(process.argv.slice(2)));\n');
	fs.writeFileSync(path.join(binDir, "pi.cmd"), `@"${process.execPath}" "%~dp0record-argv.cjs" %*\r\n`);
}

const windowsOnly = process.platform !== "win32" ? "cmd.exe shim behaviour is Windows-only" : undefined;

describe("Weasley Subagents installer", () => {
	it("pins installation to the released package version", () => {
		assert.deepEqual(buildPiArguments(parseArguments([])), ["install", `npm:weasley-subagents@${PACKAGE_VERSION}`]);
	});

	it("delegates removal to Pi without deleting user paths", () => {
		const calls: unknown[][] = [];
		const status = runCli({
			argv: ["--remove", "--project"],
			platform: "linux",
			spawn(command, args, options) {
				calls.push([command, args, options]);
				return { status: 0 } as never;
			},
		});
		assert.equal(status, 0);
		assert.deepEqual(calls[0]?.[0], "pi");
		assert.deepEqual(calls[0]?.[1], ["remove", "npm:weasley-subagents", "-l"]);
		assert.equal((calls[0]?.[2] as { shell?: boolean }).shell, false);
	});

	it("rejects unknown options before spawning", () => {
		assert.throws(() => parseArguments(["--delete-anything"]), /Unknown option/);
	});

	it("runs the Windows pi.cmd shim from PATH through the shell with quoted arguments", (t) => {
		const binDir = makeTempDir(t, "bin");
		fs.writeFileSync(path.join(binDir, "pi.cmd"), "@exit /b 0\r\n");
		const calls: SpawnCall[] = [];
		const status = runCli({ argv: ["--project"], platform: "win32", env: { PATH: `${makeTempDir(t)};${binDir}` }, spawn: recordingSpawn(calls) });
		assert.equal(status, 0);
		assert.equal(calls.length, 1);
		const [command, args, options] = calls[0]!;
		// Node rejects .cmd files without a shell (EINVAL), so a shell is required here.
		assert.equal(options.shell, true);
		assert.deepEqual(args, []);
		const shimPath = path.join(binDir, "pi.cmd").replace(/([()\][%!^"`<>&|;,= *?])/g, "^$1");
		assert.equal(command, `${shimPath} ^^^"install^^^" ^^^"npm:weasley-subagents@${PACKAGE_VERSION}^^^" ^^^"-l^^^"`);
	});

	it("reports a missing Pi on Windows without spawning", (t) => {
		const errors = captureErrors(t);
		const calls: SpawnCall[] = [];
		const status = runCli({ argv: [], platform: "win32", env: { PATH: makeTempDir(t) }, spawn: recordingSpawn(calls) });
		assert.equal(status, 1);
		assert.equal(calls.length, 0);
		assert.match(errors().join("\n"), /Pi was not found on PATH/);
	});

	it("distinguishes a missing Pi from other launch failures", (t) => {
		const errors = captureErrors(t);
		const failWith = (code: string) => recordingSpawn([], { status: null, error: Object.assign(new Error(`spawnSync pi ${code}`), { code }) });

		assert.equal(runCli({ argv: [], platform: "linux", spawn: failWith("ENOENT") }), 1);
		assert.match(errors().at(-1) ?? "", /Pi was not found on PATH/);

		assert.equal(runCli({ argv: [], platform: "linux", spawn: failWith("EACCES") }), 1);
		const lastError = errors().at(-1) ?? "";
		assert.match(lastError, /Could not run Pi \(spawnSync pi EACCES\)/);
		assert.doesNotMatch(lastError, /not found|Install/);
	});

	it("delivers the pinned arguments through a real pi.cmd shim", { skip: windowsOnly }, (t) => {
		const binDir = makeTempDir(t, "pi bin & (x86)");
		writeRecordingShim(binDir);
		const argvOut = path.join(binDir, "argv.json");
		const env = { ...process.env, PATH: `${binDir};${process.env.PATH ?? ""}`, ARGV_OUT: argvOut };
		const status = runCli({
			argv: ["--project"],
			platform: "win32",
			env,
			spawn: (command: string, args: string[], options: SpawnOptions) => spawnSync(command, args, { ...options, stdio: "pipe", env }) as never,
		});
		assert.equal(status, 0);
		assert.deepEqual(JSON.parse(fs.readFileSync(argvOut, "utf8")), ["install", `npm:weasley-subagents@${PACKAGE_VERSION}`, "-l"]);
	});

	it("keeps cmd.exe metacharacters in shim arguments literal", { skip: windowsOnly }, (t) => {
		const binDir = makeTempDir(t, "bin");
		writeRecordingShim(binDir);
		const argvOut = path.join(binDir, "argv.json");
		const marker = path.join(binDir, "injected.txt");
		const args = ["two words", `x&echo injected>"${marker}"`, "50%", "%PATH%", '"quoted"', "back\\slash\\", 'tail\\"q', "caret^", "bang!", "(paren)", "<lt>", "pipe|x", "a,b;c=d", "star*?", "", "`tick`", "[br]"];
		const result = spawnSync(buildWindowsShimCommandLine(path.join(binDir, "pi.cmd"), args), [], {
			shell: true,
			stdio: "pipe",
			encoding: "utf8",
			env: { ...process.env, ARGV_OUT: argvOut },
		});
		assert.equal(result.status, 0, result.stderr);
		assert.deepEqual(JSON.parse(fs.readFileSync(argvOut, "utf8")), args);
		assert.equal(fs.existsSync(marker), false);
	});
});
