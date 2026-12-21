#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const metadata = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8").replace(/^\uFEFF/, ""));
export const PACKAGE_NAME = metadata.name;
export const PACKAGE_VERSION = metadata.version;

export function parseArguments(argv) {
	const known = new Set(["--help", "-h", "--version", "-v", "--remove", "-r", "--project", "-l"]);
	const unknown = argv.filter((arg) => !known.has(arg));
	if (unknown.length > 0) throw new Error(`Unknown option: ${unknown[0]}`);
	return {
		help: argv.some((arg) => arg === "--help" || arg === "-h"),
		version: argv.some((arg) => arg === "--version" || arg === "-v"),
		remove: argv.some((arg) => arg === "--remove" || arg === "-r"),
		project: argv.some((arg) => arg === "--project" || arg === "-l"),
	};
}

export function buildPiArguments(options) {
	const source = options.remove ? `npm:${PACKAGE_NAME}` : `npm:${PACKAGE_NAME}@${PACKAGE_VERSION}`;
	return [options.remove ? "remove" : "install", source, ...(options.project ? ["-l"] : [])];
}

// Characters cmd.exe interprets outside double quotes, plus its token delimiters.
const CMD_METACHARACTERS = /([()\][%!^"`<>&|;,= *?])/g;

function escapeForCmd(value) {
	return value.replace(CMD_METACHARACTERS, "^$1");
}

// Quote one argument for a .cmd shim started through cmd.exe. cmd.exe parses the
// command line once and again when the shim expands %*, so the quoted argument is
// caret-escaped twice (the approach used by cross-spawn).
function quoteCmdShimArgument(value) {
	const quoted = `"${String(value).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, "$1$1")}"`;
	return escapeForCmd(escapeForCmd(quoted));
}

// Build the single command line that cmd.exe runs for a .cmd shim and its arguments.
export function buildWindowsShimCommandLine(shimPath, args) {
	return [escapeForCmd(shimPath), ...args.map(quoteCmdShimArgument)].join(" ");
}

// On Windows, npm installs Pi as a pi.cmd shim, while other package managers (for
// example a bun global install) create a pi.exe launcher. Resolve Pi on PATH
// explicitly so a missing Pi is reported as missing and cmd.exe does not pick up
// a pi.cmd from the current directory. Within each PATH directory, pi.exe is tried
// before pi.cmd, matching how cmd.exe resolves "pi" from PATH with the default
// PATHEXT (.COM;.EXE;.BAT;.CMD).
const WINDOWS_PI_NAMES = ["pi.exe", "pi.cmd"];

function findPiOnWindowsPath(env) {
	const searchPath = env.PATH ?? env.Path ?? "";
	for (const entry of searchPath.split(";")) {
		const directory = entry.trim().replace(/^"(.*)"$/, "$1");
		if (!directory) continue;
		for (const name of WINDOWS_PI_NAMES) {
			const candidate = path.join(directory, name);
			if (existsSync(candidate)) return candidate;
		}
	}
	return undefined;
}

function reportMissingPi() {
	console.error("Pi was not found on PATH. Install @earendil-works/pi-coding-agent first.");
	return 1;
}

export function runCli({ argv = process.argv.slice(2), spawn = spawnSync, platform = process.platform, env = process.env } = {}) {
	let options;
	try {
		options = parseArguments(argv);
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		return 2;
	}
	if (options.help) {
		console.log(`Weasley Subagents ${PACKAGE_VERSION}

Usage:
  npx ${PACKAGE_NAME}              Install this exact released version
  npx ${PACKAGE_NAME} --remove     Remove the managed npm package
  npx ${PACKAGE_NAME} --project    Manage the current project's Pi settings

Removal is delegated to Pi's package manager. User configuration and run
artifacts are intentionally left untouched.`);
		return 0;
	}
	if (options.version) {
		console.log(PACKAGE_VERSION);
		return 0;
	}
	const piArguments = buildPiArguments(options);
	let result;
	if (platform === "win32") {
		const pi = findPiOnWindowsPath(env);
		if (!pi) return reportMissingPi();
		// Node refuses to spawn .cmd files without a shell (EINVAL), so a shim runs
		// through cmd.exe as one pre-quoted command line. pi.exe starts directly.
		result = pi.toLowerCase().endsWith(".cmd")
			? spawn(buildWindowsShimCommandLine(pi, piArguments), [], { stdio: "inherit", shell: true })
			: spawn(pi, piArguments, { stdio: "inherit", shell: false });
	} else {
		result = spawn("pi", piArguments, { stdio: "inherit", shell: false });
	}
	if (result.error) {
		if (result.error.code === "ENOENT") return reportMissingPi();
		console.error(`Could not run Pi (${result.error.message}).`);
		return 1;
	}
	return result.status ?? 1;
}

// Run the CLI only when this file is the process entry point, not when it is
// imported. npm starts the bin through a symlink on POSIX and a .cmd shim on
// Windows, and Node loads the entry module from its real path, so compare real
// paths. (Building a URL from "file:///" plus an absolute POSIX path gives
// "//path", which never matched, so the CLI silently did nothing on macOS/Linux.)
function isProcessEntryPoint(scriptPath, moduleUrl) {
	if (!scriptPath) return false;
	try {
		return realpathSync(scriptPath) === realpathSync(fileURLToPath(moduleUrl));
	} catch {
		return false;
	}
}

if (isProcessEntryPoint(process.argv[1], import.meta.url)) process.exitCode = runCli();
