package generator

import "path/filepath"

func pagePath(outputDir, route string) string {
	if route == "/" {
		return filepath.Join(outputDir, "index.html")
	}
	return filepath.Join(outputDir, route, "index.html")
}

func projectRoute(slug string) string {
	return "/projects/" + slug + "/"
}

func noteRoute(slug string) string {
	return "/notes/" + slug + "/"
}
