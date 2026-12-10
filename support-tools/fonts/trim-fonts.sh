#!/bin/bash
# iterate over all .ttf and .otf files in a folder
for file in *.ttf *.otf; do
  # get the original name with extension
  originalNameWithExtension="$file"
  # get the original name without extension
  originalNameWithoutExtension="${file%.*}"
  # call myScript with the original name with extension and the output folder/original name without extension
  ../../support-tools/fonts/trim-ttf-font.pe "$originalNameWithExtension" "../../assets/fonts/$originalNameWithoutExtension.ttf"
done
