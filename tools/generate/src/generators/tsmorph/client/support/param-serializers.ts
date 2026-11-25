/**
 * Detects whether a value is a plain key-value dictionary (OpenAPI object schema)
 * rather than a class instance, Date, RegExp, or primitive.
 */
function isPlainObject(v: unknown): v is Record<string, unknown> {
	if (typeof v !== 'object' || v === null)
		return false;
	const proto = Object.getPrototypeOf(v);
	return proto === null || proto === Object.prototype;
}

/**
 * Converts any scalar value (including Date, BigInt, and value objects)
 * into its canonical OpenAPI string representation.
 */
function toScalarString(value: unknown): string | undefined {
	if (value === undefined)
		return undefined;
	if (value === null)
		return '';
	if (value instanceof Date) {
		if (isNaN(value.getTime()))
			return '';
		return value.toISOString();
	}
	if (typeof value === 'object') {
		const obj = value as any;
		if (typeof obj.toISOString === 'function')
			return obj.toISOString();
		if (typeof obj.toJSON === 'function')
			return String(obj.toJSON());
	}
	return String(value);
}

/**
 * Encodes a scalar value safely for URL queries or path segments.
 */
function encodeScalar(value: unknown): string {
	const s = toScalarString(value);
	return s !== undefined ? encodeURIComponent(s) : '';
}

/**
 * In the absence of a dependent library, these keyed functions allows us to quickly serialize parameters (client side) based on OpenAPI style / explode attributes.
 * <p>
 * Assume a param named 'color' has one of the following values:<br/>
 *  primitive -> true<br/>
 *  array -> ["blue","black","brown"]<br/>
 *  object -> { "R": 100, "G": 200, "B": 150 }<br/>
 * </p>
 * Remember that the usage of 'name' as a prefix depends somewhat on 'in' (query vs cookie vs path, etc.).
 * Callers of these routines should pass undefined for 'name' if the context does not call for the name prefix
 */
export const ParamSerializers = Object.freeze({
	// form (style: form, explode: false) -> query & cookie
	// color=blue,black,brown | color=R,100,G,200
	f: (value: any, name: string): string => {
		if (value === undefined)
			return '';
		if (Array.isArray(value)) {
			if (value.length === 0) return '';
			return `${name}=${value.map(encodeScalar).join(',')}`;
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return '';
			const pairs = keys.map(k => `${encodeURIComponent(k)},${encodeScalar(value[k])}`).join(',');
			return `${name}=${pairs}`;
		}
		return `${name}=${encodeScalar(value)}`;
	},

	// form-explode (style: form, explode: true) -> query & cookie
	// color=blue&color=black | R=100&G=200
	fe: (value: any, name: string): string => {
		if (value === undefined)
			return '';
		if (Array.isArray(value)) {
			if (value.length === 0) return '';
			return value.map(v => `${name}=${encodeScalar(v)}`).join('&');
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return '';
			return keys.map(k => `${encodeURIComponent(k)}=${encodeScalar(value[k])}`).join('&');
		}
		return `${name}=${encodeScalar(value)}`;
	},

	// simple (style: simple, explode: false) -> path & header
	s: (value: any, encode: boolean): string | undefined => {
		if (value === undefined)
			return undefined;
		const enc = encode ? encodeURIComponent : (s: string) => s;
		if (Array.isArray(value)) {
			if (value.length === 0) return undefined;
			return value.map(v => enc(toScalarString(v) ?? '')).join(',');
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return undefined;
			return keys.map(k => `${enc(k)},${enc(toScalarString(value[k]) ?? '')}`).join(',');
		}
		const scalar = toScalarString(value);
		return scalar !== undefined ? enc(scalar) : undefined;
	},

	// simple-explode (style: simple, explode: true) -> path & header
	se: (value: any, encode: boolean): string | undefined => {
		if (value === undefined)
			return undefined;
		const enc = encode ? encodeURIComponent : (s: string) => s;
		if (Array.isArray(value)) {
			if (value.length === 0) return undefined;
			return value.map(v => enc(toScalarString(v) ?? '')).join(',');
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return undefined;
			return keys.map(k => `${enc(k)}=${enc(toScalarString(value[k]) ?? '')}`).join(',');
		}
		const scalar = toScalarString(value);
		return scalar !== undefined ? enc(scalar) : undefined;
	},

	// matrix (style: matrix, explode: false) -> path
	// Note: leading ';' must be literal, not URL-encoded
	m: (value: any, name?: string): string => {
		if (value === undefined)
			return '';
		const prefix = name ? `${encodeURIComponent(name)}=` : '';
		if (Array.isArray(value)) {
			if (value.length === 0) return '';
			return `;${prefix}${value.map(encodeScalar).join(',')}`;
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return '';
			return `;${keys.map(k => `${encodeURIComponent(k)},${encodeScalar(value[k])}`).join(',')}`;
		}
		return `;${prefix}${encodeScalar(value)}`;
	},

	// matrix-explode (style: matrix, explode: true) -> path
	me: (value: any, name?: string): string => {
		if (value === undefined)
			return '';
		if (Array.isArray(value)) {
			if (value.length === 0) return '';
			const n = name ? encodeURIComponent(name) : '';
			return ';' + value.map(v => `${n}=${encodeScalar(v)}`).join(';');
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return '';
			return ';' + keys.map(k => `${encodeURIComponent(k)}=${encodeScalar(value[k])}`).join(';');
		}
		const prefix = name ? `${encodeURIComponent(name)}=` : '';
		return `;${prefix}${encodeScalar(value)}`;
	},

	// label (style: label, explode: false) -> path
	l: (value: any): string => {
		if (value === undefined)
			return '';
		if (Array.isArray(value)) {
			if (value.length === 0) return '';
			return `.${value.map(encodeScalar).join('.')}`;
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return '';
			return `.${keys.map(k => `${encodeURIComponent(k)}.${encodeScalar(value[k])}`).join('.')}`;
		}
		return `.${encodeScalar(value)}`;
	},

	// label-explode (style: label, explode: true) -> path
	le: (value: any): string => {
		if (value === undefined)
			return '';
		if (Array.isArray(value)) {
			if (value.length === 0) return '';
			return `.${value.map(encodeScalar).join('.')}`;
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return '';
			return `.${keys.map(k => `${encodeURIComponent(k)}=${encodeScalar(value[k])}`).join('.')}`;
		}
		return `.${encodeScalar(value)}`;
	},

	// space-delimited (style: spaceDelimited, explode: false) -> query
	sd: (value: any, name: string): string => {
		if (value === undefined)
			return '';
		if (Array.isArray(value)) {
			if (value.length === 0) return '';
			return `${name}=${value.map(encodeScalar).join('%20')}`;
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return '';
			return `${name}=${keys.map(k => `${encodeURIComponent(k)}%20${encodeScalar(value[k])}`).join('%20')}`;
		}
		return `${name}=${encodeScalar(value)}`;
	},

	// pipe-delimited (style: pipeDelimited, explode: false) -> query
	pd: (value: any, name: string): string => {
		if (value === undefined)
			return '';
		if (Array.isArray(value)) {
			if (value.length === 0) return '';
			return `${name}=${value.map(encodeScalar).join('|')}`;
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return '';
			return `${name}=${keys.map(k => `${encodeURIComponent(k)}|${encodeScalar(value[k])}`).join('|')}`;
		}
		return `${name}=${encodeScalar(value)}`;
	},

	// deep-object (style: deepObject, explode: true) -> query
	do: (value: any, name: string): string => {
		if (value === undefined)
			return '';
		if (Array.isArray(value)) {
			if (value.length === 0) return '';
			return value.map(v => `${name}=${encodeScalar(v)}`).join('&');
		}
		if (isPlainObject(value)) {
			const keys = Object.keys(value);
			if (keys.length === 0) return '';
			return keys.map(k => `${name}[${encodeURIComponent(k)}]=${encodeScalar(value[k])}`).join('&');
		}
		return `${name}=${encodeScalar(value)}`;
	}
});
