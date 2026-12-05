function BrandLogo({ className = '', alt = 'The Base TCG', onClick }) {
    const classes = className ? `brand-logo ${className}` : 'brand-logo'

    return (
        <button
            type="button"
            className={classes}
            onClick={onClick}
            aria-label={alt}
            style={{ all: 'unset', display: 'inline-flex', cursor: onClick ? 'pointer' : 'default' }}
        >
            <img
                src="/logo.png"
                alt={alt}
                className="brand-logo-image"
                style={{ display: 'block', width: '100%', height: 'auto' }}
            />
        </button>
    )
}

export default BrandLogo
